import { describe, expect, it } from 'vitest'
import {
  applyCommand,
  checkAalDocument,
  createComponent,
  createEmptyAalDocument,
  duplicateComponent,
  uniqueName,
  DUPLICATE_OFFSET,
  type AalCommand,
  type AalComponent,
  type AalConnection,
  type AalDocument,
  type CommandResult,
} from '../src/index'

/* ------------------------------- fixtures -------------------------------- */

const component = (id: string, overrides: Partial<AalComponent> = {}): AalComponent => ({
  id,
  type: 'service',
  name: id.toUpperCase(),
  position: { x: 0, y: 0 },
  config: { capacityRps: 100, processingLatencyMs: 5 },
  metadata: {},
  ...overrides,
})

const connection = (id: string, from: string, to: string): AalConnection => ({
  id,
  from,
  to,
  type: 'synchronous',
  config: {},
  metadata: {},
})

/** api → svc → db, one group, one scenario entering at api. */
function baseDoc(): AalDocument {
  return deepFreeze({
    ...createEmptyAalDocument({ id: 'sys', name: 'System' }),
    components: [component('api'), component('svc'), component('db', { type: 'relational_database' })],
    connections: [connection('k1', 'api', 'svc'), connection('k2', 'svc', 'db')],
    groups: [{ id: 'g1', name: 'Core', componentIds: ['svc', 'db'], metadata: {} }],
    scenarios: [
      {
        id: 's1',
        name: 'Peak',
        workload: { entryComponentId: 'api', arrivalRatePerSec: 50 },
        faults: [],
        overrides: {},
        metadata: {},
      },
    ],
  })
}

/** Inputs are frozen: any mutation of the input document throws in strict mode. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze)
    Object.freeze(value)
  }
  return value
}

function expectOk(result: CommandResult): AalDocument {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result.issues)}`)
  return result.doc
}

function expectRejected(result: CommandResult, input: AalDocument, code: string) {
  expect(result.ok).toBe(false)
  expect(result.doc).toBe(input) // the original, untouched
  expect(result.issues.map((i) => i.code)).toContain(code)
}

const ids = (items: { id: string }[]) => items.map((i) => i.id)

/* -------------------------------- components ------------------------------ */

describe('applyCommand — components', () => {
  it('addComponent appends without mutating the input', () => {
    const doc = baseDoc()
    const next = expectOk(applyCommand(doc, { op: 'addComponent', component: component('cache', { type: 'cache' }) }))
    expect(ids(next.components)).toEqual(['api', 'svc', 'db', 'cache'])
    expect(ids(doc.components)).toEqual(['api', 'svc', 'db'])
  })

  it('addComponent with an existing id is rejected (DUPLICATE_COMPONENT_ID)', () => {
    const doc = baseDoc()
    expectRejected(applyCommand(doc, { op: 'addComponent', component: component('svc') }), doc, 'DUPLICATE_COMPONENT_ID')
  })

  it('addComponent of an unknown type is allowed with a warning', () => {
    const doc = baseDoc()
    const result = applyCommand(doc, { op: 'addComponent', component: component('x', { type: 'quantum_bus' }) })
    expect(result.ok).toBe(true)
    expect(result.issues.map((i) => i.code)).toContain('UNKNOWN_COMPONENT_TYPE')
  })

  it('updateComponent merges config: values replace, undefined/null delete', () => {
    const doc = baseDoc()
    const next = expectOk(
      applyCommand(doc, {
        op: 'updateComponent',
        id: 'svc',
        patch: { name: 'Orders', config: { capacityRps: 250, processingLatencyMs: undefined, replicas: null, tier: 'gold' } },
      }),
    )
    const svc = next.components.find((c) => c.id === 'svc')!
    expect(svc.name).toBe('Orders')
    expect(svc.config).toEqual({ capacityRps: 250, tier: 'gold' })
    expect(svc.position).toEqual({ x: 0, y: 0 })
  })

  it('updateComponent rejects structurally invalid values (empty name, negative capacity)', () => {
    const doc = baseDoc()
    expectRejected(applyCommand(doc, { op: 'updateComponent', id: 'svc', patch: { name: '' } }), doc, 'AAL_SCHEMA_INVALID')
    const negative = applyCommand(doc, { op: 'updateComponent', id: 'svc', patch: { config: { capacityRps: -1 } } })
    expectRejected(negative, doc, 'AAL_SCHEMA_INVALID')
    expect(negative.issues[0]!.entityIds).toEqual(['svc'])
    expect(negative.issues[0]!.message).toMatch(/^component "svc"\.config\.capacityRps/)
  })

  it('update/move/remove of an unknown component is rejected (COMMAND_UNKNOWN_ENTITY)', () => {
    const doc = baseDoc()
    for (const command of [
      { op: 'updateComponent', id: 'nope', patch: { name: 'x' } },
      { op: 'moveComponent', id: 'nope', position: { x: 1, y: 1 } },
      { op: 'removeComponent', id: 'nope' },
    ] satisfies AalCommand[]) {
      expectRejected(applyCommand(doc, command), doc, 'COMMAND_UNKNOWN_ENTITY')
    }
  })

  it('moveComponent changes only the position', () => {
    const doc = baseDoc()
    const next = expectOk(applyCommand(doc, { op: 'moveComponent', id: 'db', position: { x: 40, y: -10 } }))
    expect(next.components.find((c) => c.id === 'db')).toEqual({ ...doc.components[2], position: { x: 40, y: -10 } })
  })

  it('removeComponent cascades to its connections and group memberships', () => {
    const doc = baseDoc()
    const next = expectOk(applyCommand(doc, { op: 'removeComponent', id: 'db' }))
    expect(ids(next.components)).toEqual(['api', 'svc'])
    expect(ids(next.connections)).toEqual(['k1'])
    expect(next.groups[0]!.componentIds).toEqual(['svc'])
  })

  it('removeComponent is rejected when a scenario uses it as the entry point', () => {
    const doc = baseDoc()
    expectRejected(applyCommand(doc, { op: 'removeComponent', id: 'api' }), doc, 'SCENARIO_BAD_ENTRY')
  })

  it('duplicateComponents copies with unique names and an offset, without connections', () => {
    const doc = baseDoc()
    const next = expectOk(
      applyCommand(doc, {
        op: 'duplicateComponents',
        items: [
          { sourceId: 'svc', newId: 'svc-2' },
          { sourceId: 'svc', newId: 'svc-3' },
        ],
      }),
    )
    const copies = next.components.slice(3)
    expect(copies.map((c) => [c.id, c.name])).toEqual([
      ['svc-2', 'SVC 2'],
      ['svc-3', 'SVC 3'],
    ])
    expect(copies[0]!.position).toEqual({ x: DUPLICATE_OFFSET, y: DUPLICATE_OFFSET })
    expect(next.connections).toHaveLength(2)
  })

  it('duplicateComponents with an unknown source is rejected', () => {
    const doc = baseDoc()
    expectRejected(
      applyCommand(doc, { op: 'duplicateComponents', items: [{ sourceId: 'ghost', newId: 'g2' }] }),
      doc,
      'COMMAND_UNKNOWN_ENTITY',
    )
  })
})

/* ------------------------------- connections ------------------------------ */

describe('applyCommand — connections', () => {
  it('connect appends a connection between existing components', () => {
    const doc = baseDoc()
    const next = expectOk(applyCommand(doc, { op: 'connect', connection: connection('k3', 'api', 'db') }))
    expect(ids(next.connections)).toEqual(['k1', 'k2', 'k3'])
  })

  it('connect to a missing component is rejected (dangling)', () => {
    const doc = baseDoc()
    expectRejected(applyCommand(doc, { op: 'connect', connection: connection('k3', 'api', 'ghost') }), doc, 'DANGLING_CONNECTION_TARGET')
  })

  it('updateConnection sets type/config and null removes the protocol', () => {
    const doc = applyCommandOk(baseDoc(), {
      op: 'updateConnection',
      id: 'k1',
      patch: { protocol: 'HTTP', type: 'asynchronous', config: { latencyMs: 3 } },
    })
    const k1 = doc.connections[0]!
    expect([k1.type, k1.protocol, k1.config]).toEqual(['asynchronous', 'HTTP', { latencyMs: 3 }])

    const cleared = applyCommandOk(doc, { op: 'updateConnection', id: 'k1', patch: { protocol: null } })
    expect('protocol' in cleared.connections[0]!).toBe(false)
  })

  it('updateConnection rejects non-integer retries (schema)', () => {
    const doc = baseDoc()
    expectRejected(
      applyCommand(doc, { op: 'updateConnection', id: 'k1', patch: { config: { retries: 1.5 } } }),
      doc,
      'AAL_SCHEMA_INVALID',
    )
  })

  it('disconnect removes a connection; unknown id is rejected', () => {
    const doc = baseDoc()
    expect(ids(applyCommandOk(doc, { op: 'disconnect', id: 'k2' }).connections)).toEqual(['k1'])
    expectRejected(applyCommand(doc, { op: 'disconnect', id: 'k9' }), doc, 'COMMAND_UNKNOWN_ENTITY')
  })
})

/* ------------------------------ scenarios/system --------------------------- */

describe('applyCommand — scenarios and system', () => {
  const scenario = {
    id: 's2',
    name: 'Outage',
    workload: { entryComponentId: 'api', arrivalRatePerSec: 10 },
    faults: [{ kind: 'component_outage', targetId: 'db' }],
    overrides: {},
    metadata: {},
  }

  it('addScenario / removeScenario', () => {
    const doc = baseDoc()
    const added = applyCommandOk(doc, { op: 'addScenario', scenario })
    expect(ids(added.scenarios)).toEqual(['s1', 's2'])
    expect(ids(applyCommandOk(added, { op: 'removeScenario', id: 's1' }).scenarios)).toEqual(['s2'])
  })

  it('addScenario with a bad entry is rejected', () => {
    const doc = baseDoc()
    expectRejected(
      applyCommand(doc, { op: 'addScenario', scenario: { ...scenario, workload: { entryComponentId: 'ghost', arrivalRatePerSec: 1 } } }),
      doc,
      'SCENARIO_BAD_ENTRY',
    )
  })

  it('updateScenario patches fields and null removes optional ones', () => {
    const doc = applyCommandOk(baseDoc(), { op: 'updateScenario', id: 's1', patch: { name: 'Black Friday', seed: 7, durationSeconds: 60 } })
    expect(doc.scenarios[0]).toMatchObject({ name: 'Black Friday', seed: 7, durationSeconds: 60 })
    const cleared = applyCommandOk(doc, { op: 'updateScenario', id: 's1', patch: { workload: null, seed: null } })
    expect('workload' in cleared.scenarios[0]!).toBe(false)
    expect('seed' in cleared.scenarios[0]!).toBe(false)
    expect(cleared.scenarios[0]!.durationSeconds).toBe(60)
  })

  it('updateSystem renames and null removes the description', () => {
    const doc = applyCommandOk(baseDoc(), { op: 'updateSystem', patch: { name: 'Shop', description: 'demo' } })
    expect(doc.system).toEqual({ id: 'sys', name: 'Shop', description: 'demo' })
    expect(applyCommandOk(doc, { op: 'updateSystem', patch: { description: null } }).system).toEqual({ id: 'sys', name: 'Shop' })
  })
})

/* ---------------------------------- batch --------------------------------- */

describe('applyCommand — batch', () => {
  it('applies in order and checks only the final state (connect before add is fine)', () => {
    const doc = baseDoc()
    const next = expectOk(
      applyCommand(doc, {
        op: 'batch',
        commands: [
          { op: 'connect', connection: connection('k3', 'svc', 'cache') },
          { op: 'addComponent', component: component('cache', { type: 'cache' }) },
        ],
      }),
    )
    expect(ids(next.components)).toContain('cache')
    expect(ids(next.connections)).toContain('k3')
  })

  it('is all-or-nothing: one bad command rejects the whole batch', () => {
    const doc = baseDoc()
    expectRejected(
      applyCommand(doc, {
        op: 'batch',
        commands: [
          { op: 'addComponent', component: component('cache') },
          { op: 'updateComponent', id: 'cache', patch: { config: { capacityRps: -5 } } },
        ],
      }),
      doc,
      'AAL_SCHEMA_INVALID',
    )
  })

  it('supports nesting and an empty batch is a no-op', () => {
    const doc = baseDoc()
    expect(expectOk(applyCommand(doc, { op: 'batch', commands: [] }))).toEqual(doc)
    const nested = expectOk(
      applyCommand(doc, { op: 'batch', commands: [{ op: 'batch', commands: [{ op: 'disconnect', id: 'k1' }] }] }),
    )
    expect(ids(nested.connections)).toEqual(['k2'])
  })
})

/* --------------------------------- policy --------------------------------- */

describe('applyCommand — policy', () => {
  /** A document that is already broken: dangling connection k9 → ghost. */
  const broken = () =>
    deepFreeze({ ...baseDoc(), connections: [...baseDoc().connections, connection('k9', 'svc', 'ghost')] })

  it('pre-existing errors do not block unrelated edits, and stay reported', () => {
    const doc = broken()
    const result = applyCommand(doc, { op: 'updateComponent', id: 'api', patch: { name: 'Edge' } })
    expect(result.ok).toBe(true)
    expect(result.issues.map((i) => i.code)).toContain('DANGLING_CONNECTION_TARGET')
  })

  it('an edit that fixes a pre-existing error is accepted', () => {
    const result = applyCommand(broken(), { op: 'disconnect', id: 'k9' })
    expect(result.ok).toBe(true)
    expect(result.issues.filter((i) => i.severity === 'error')).toEqual([])
  })

  it('pre-existing structural errors keep their identity when indices shift', () => {
    const doc = deepFreeze({
      ...baseDoc(),
      components: [...baseDoc().components, component('bad', { config: { capacityRps: -1 } })],
    })
    // Removing an earlier component shifts "bad" from index 3 to 2 — must not count as a new error.
    const result = applyCommand(doc, {
      op: 'batch',
      commands: [
        { op: 'disconnect', id: 'k1' },
        { op: 'updateScenario', id: 's1', patch: { workload: null } },
        { op: 'removeComponent', id: 'api' },
      ],
    })
    expect(result.ok).toBe(true)
  })

  it('warnings never block (isolating a component)', () => {
    const result = applyCommand(baseDoc(), { op: 'disconnect', id: 'k2' })
    expect(result.ok).toBe(true)
    expect(result.issues.map((i) => i.code)).toContain('ISOLATED_COMPONENT')
  })

  it('is deterministic: same document + command → equal results', () => {
    const command: AalCommand = { op: 'duplicateComponents', items: [{ sourceId: 'api', newId: 'api-2' }] }
    expect(applyCommand(baseDoc(), command)).toEqual(applyCommand(baseDoc(), command))
  })

  it('commands are JSON round-trippable (loggable / replayable / model-emittable)', () => {
    const command: AalCommand = {
      op: 'batch',
      commands: [
        { op: 'addComponent', component: component('q', { type: 'message_queue' }) },
        { op: 'connect', connection: connection('k3', 'svc', 'q') },
        { op: 'updateConnection', id: 'k3', patch: { type: 'asynchronous', protocol: null } },
      ],
    }
    const replayed = JSON.parse(JSON.stringify(command)) as AalCommand
    expect(applyCommand(baseDoc(), replayed)).toEqual(applyCommand(baseDoc(), command))
  })
})

/* ------------------------------ check & builders --------------------------- */

describe('checkAalDocument', () => {
  it('is clean for a valid document', () => {
    expect(checkAalDocument(baseDoc()).filter((i) => i.severity === 'error')).toEqual([])
  })

  it('reports structural problems by entity id', () => {
    const doc = { ...baseDoc(), connections: [{ ...connection('k1', 'api', 'svc'), config: { timeoutMs: -2 } }] }
    const issues = checkAalDocument(doc)
    expect(issues).toContainEqual(
      expect.objectContaining({ code: 'AAL_SCHEMA_INVALID', entityIds: ['k1'], message: expect.stringMatching(/^connection "k1"\.config\.timeoutMs/) }),
    )
  })
})

describe('builders', () => {
  it('uniqueName suffixes collisions', () => {
    expect(uniqueName('Service', [])).toBe('Service')
    expect(uniqueName('Service', ['Service', 'Service 2'])).toBe('Service 3')
  })

  it('createComponent uses the catalogue label and default config', () => {
    const c = createComponent('cache', { x: 5, y: 6 }, 'c1', [])
    expect(c).toMatchObject({ id: 'c1', type: 'cache', name: 'Cache', position: { x: 5, y: 6 }, metadata: {} })
    expect(c.config.capacityRps).toBeGreaterThan(0)
  })

  it('createComponent of an unknown type falls back to the type id with empty config', () => {
    expect(createComponent('mystery', { x: 0, y: 0 }, 'm', [])).toMatchObject({ name: 'mystery', config: {} })
  })

  it('duplicateComponent copies deeply enough that edits do not leak', () => {
    const source = component('svc', { metadata: { owner: 'team-a' } })
    const copy = duplicateComponent(source, 'svc-2', [source.name])
    copy.config.capacityRps = 1
    copy.metadata.owner = 'team-b'
    expect(source.config.capacityRps).toBe(100)
    expect(source.metadata.owner).toBe('team-a')
  })
})

function applyCommandOk(doc: AalDocument, command: AalCommand): AalDocument {
  return expectOk(applyCommand(doc, command))
}
