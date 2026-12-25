import { describe, expect, it } from 'vitest'
import {
  AAL_VERSION,
  applyCommand,
  baseAvailabilityOf,
  createEmptyAalDocument,
  parseAalDocument,
  serializeAalDocument,
} from '../src/index'

const docWith = (version: string, config: Record<string, unknown> = {}, fault: Record<string, unknown> = {}) => ({
  aalVersion: version,
  system: { id: 's', name: 'S' },
  components: [{ id: 'db', type: 'relational_database', name: 'DB', config }],
  scenarios: [{ id: 'sc', name: 'Sc', faults: [{ kind: 'component_outage', targetId: 'db', ...fault }] }],
})

describe('AAL 1.1', () => {
  it('new documents are 1.1; 1.0 documents stay valid unchanged', () => {
    expect(AAL_VERSION).toBe('1.1')
    expect(createEmptyAalDocument({ id: 's', name: 'S' }).aalVersion).toBe('1.1')
    const old = parseAalDocument(docWith('1.0'))
    expect(old.ok).toBe(true)
    if (old.ok) expect(old.document.aalVersion).toBe('1.0')
  })

  it('accepts and round-trips the new optional fields', () => {
    const input = docWith('1.1', { replicas: 3, availability: 0.9995, queueCapacity: 200 }, { startSeconds: 10, durationSeconds: 20 })
    const parsed = parseAalDocument(input)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const again = parseAalDocument(JSON.parse(serializeAalDocument(parsed.document)))
    expect(again.ok && again.document).toEqual(parsed.document)
  })

  it.each([
    [{ replicas: 0 }],
    [{ replicas: 1.5 }],
    [{ availability: 1.2 }],
    [{ availability: -0.1 }],
    [{ queueCapacity: -1 }],
  ])('rejects invalid component field %o', (config) => {
    expect(parseAalDocument(docWith('1.1', config)).ok).toBe(false)
  })

  it('rejects invalid fault timing', () => {
    expect(parseAalDocument(docWith('1.1', {}, { startSeconds: -1 })).ok).toBe(false)
    expect(parseAalDocument(docWith('1.1', {}, { durationSeconds: 0 })).ok).toBe(false)
  })

  it('the command layer enforces the new constraints', () => {
    const doc = { ...createEmptyAalDocument({ id: 's', name: 'S' }) }
    const added = applyCommand(doc, {
      op: 'addComponent',
      component: { id: 'svc', type: 'service', name: 'Svc', position: { x: 0, y: 0 }, config: {}, metadata: {} },
    })
    if (!added.ok) throw new Error('setup')
    expect(applyCommand(added.doc, { op: 'updateComponent', id: 'svc', patch: { config: { replicas: 0 } } }).ok).toBe(false)
    expect(applyCommand(added.doc, { op: 'updateComponent', id: 'svc', patch: { config: { replicas: 3 } } }).ok).toBe(true)
  })

  it('unsupported versions name the supported list', () => {
    const r = parseAalDocument(docWith('2.0'))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors[0]!.message).toMatch(/Supported: 1\.0, 1\.1/)
  })

  it('baseAvailabilityOf: explicit value wins, else the catalogue default (assumed)', () => {
    expect(baseAvailabilityOf('service', 0.95)).toEqual({ value: 0.95, assumed: false })
    expect(baseAvailabilityOf('load_balancer', undefined)).toEqual({ value: 0.9995, assumed: true })
    expect(baseAvailabilityOf('cdn', undefined)).toEqual({ value: 0.9999, assumed: true })
    expect(baseAvailabilityOf('mystery', undefined)).toEqual({ value: 0.999, assumed: true })
  })
})
