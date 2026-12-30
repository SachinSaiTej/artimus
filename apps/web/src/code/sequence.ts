/**
 * What an API or job sets off, call by call, down to methods and across services.
 * Follows the code map inside a service, and the project's topics and APIs between
 * services. Read from the code, not recorded: branches are all shown, and what
 * cannot be followed is said so.
 */
import type { AalDocument, AalFlow, CodeUnit } from '@artimus/aal-spec'
import { findApi, referencedService, type ProjectGraph } from '../project/project-graph'
import { codeOf, indexOf } from './code-graph'

const MAX_MESSAGES = 250
const MAX_DEPTH = 30

export interface SequenceSource {
  id: string
  name: string
  aal: AalDocument
}

export interface Participant {
  id: string
  name: string
  kind: 'start' | 'unit' | 'system'
  /** Service it belongs to. */
  architecture?: string
  component?: string
  unit?: CodeUnit
}

export interface SequenceMessage {
  from: string
  to: string
  label: string
  /** Where the call is written. */
  architecture?: string
  file?: string
  line?: number
  async?: boolean
  /** The code does not say which implementation runs. */
  oneOf?: { index: number; of: number }
  /** Already shown in full further up. */
  repeated?: boolean
  /** Could not be followed. */
  gap?: boolean
  depth: number
}

export interface Sequence {
  participants: Participant[]
  messages: SequenceMessage[]
  gaps: string[]
  /** The rest was left out because there is too much. */
  cut: boolean
}

interface Place {
  source: SequenceSource
  component: string
  method: string
}

const PUBLISH = /^publish (.+)$/

export function buildSequence(sources: readonly SequenceSource[], graph: ProjectGraph, architecture: string, flow: AalFlow, showMinor: boolean): Sequence {
  const participants = new Map<string, Participant>()
  const result: Sequence = { participants: [], messages: [], gaps: [], cut: false }
  const expanded = new Set<string>()
  const later: (() => void)[] = []
  const sourceOf = new Map(sources.map((s) => [s.id, s]))
  const nameOf = (source: SequenceSource, component: string): string => source.aal.components.find((c) => c.id === component)?.name ?? component

  const join = (p: Participant): string => {
    if (!participants.has(p.id)) participants.set(p.id, p)
    return p.id
  }
  const send = (message: SequenceMessage): boolean => {
    if (result.messages.length >= MAX_MESSAGES) {
      result.cut = true
      return false
    }
    result.messages.push(message)
    return true
  }
  const gap = (text: string): void => void (result.gaps.includes(text) || result.gaps.push(text))
  const refOf = (at: Place) => {
    const service = codeOf(at.source.aal, at.component)
    const ref = service && indexOf(service).methods.get(at.method)
    return service && ref ? { service, ...ref } : undefined
  }
  const unitParticipant = (at: Place, unit: CodeUnit): string => join({ id: `${at.source.id} ${codeOf(at.source.aal, at.component)!.components[0]} ${unit.id}`, name: unit.name, kind: 'unit', architecture: at.source.id, component: at.component, unit })
  const systemParticipant = (source: SequenceSource, component: string): string => {
    const name = nameOf(source, component)
    const type = source.aal.components.find((c) => c.id === component)?.type ?? ''
    // The same broker is drawn in every service that uses it.
    const shared = /^(event_stream|message_queue)$/.test(type) || source.aal.components.find((c) => c.id === component)?.metadata.outside === true
    return join({ id: shared ? `system ${name.toLowerCase()}` : `${source.id} system ${component}`, name, kind: 'system', ...(shared ? {} : { architecture: source.id }) })
  }

  /** Enter a method: the message that gets there, then everything it does. */
  const enter = (from: string, at: Place, message: Omit<SequenceMessage, 'from' | 'to' | 'depth'>, depth: number): void => {
    const ref = refOf(at)
    if (!ref) return
    const to = unitParticipant(at, ref.unit)
    const key = `${at.source.id} ${ref.service.components[0]} ${at.method}`
    const seen = expanded.has(key)
    if (!send({ from, to, ...message, ...(seen && ref.method.calls.length > 0 ? { repeated: true } : {}), depth }) || seen || depth > MAX_DEPTH) return
    expanded.add(key)
    const { source, component } = at
    const where = (line: number) => ({ architecture: source.id, file: ref.unit.file, line })

    for (const call of ref.method.calls) {
      if (call.gap) {
        send({ from: to, to, label: call.gap, ...where(call.line), gap: true, depth: depth + 1 })
        gap(`${ref.unit.name}.${ref.method.name}: ${call.gap}`)
      }
      const targets = (call.to ?? []).filter((id) => showMinor || !indexOf(ref.service).methods.get(id)?.method.minor)
      targets.forEach((method, i) => {
        const target = indexOf(ref.service).methods.get(method)!
        enter(to, { source, component, method }, { label: `${target.method.name}()`, ...where(call.line), ...(targets.length > 1 ? { oneOf: { index: i + 1, of: targets.length } } : {}) }, depth + 1)
      })
      if (!call.reach) continue

      const { reach } = call
      const continues: Place[] = (reach.next ?? []).map((n) => ({ source, component: n.component, method: n.method }))
      const topic = PUBLISH.exec(reach.label)?.[1]
      if (reach.async) {
        const system = systemParticipant(source, reach.component)
        if (!send({ from: to, to: system, label: reach.label, ...where(call.line), async: true, depth: depth + 1 })) return
        for (const end of topic ? (graph.topics.find((t) => t.name === topic)?.consumers ?? []) : []) {
          const place = end.service !== source.id || continues.length === 0 ? handlerOf(end.service, end.flow) : undefined
          if (place) continues.push(place)
          else if (end.service !== source.id) gap(`${sourceOf.get(end.service)?.name ?? end.service} consumes ${topic}, but its code is not in the project. Ingest it again to see more.`)
        }
        // Consumers work on their own time: after everything the caller does itself.
        for (const place of continues) later.push(() => enter(system, place, { label: topic ? `consume ${topic}` : reach.label, async: true }, depth + 2))
        continue
      }
      const other = referencedService(graph, source.id, reach.component)
      if (other && continues.length === 0) {
        const place = handlerOf(other, findApi(graph.services.find((s) => s.id === other)?.flows ?? [], reach.label))
        if (place) continues.push(place)
        else gap(`What ${sourceOf.get(other)?.name ?? other} does for ${reach.label} is not known. Ingest it again to see more.`)
      }
      if (continues.length > 0) for (const place of continues) enter(to, place, { label: reach.label, ...where(call.line) }, depth + 1)
      else send({ from: to, to: systemParticipant(source, reach.component), label: reach.label, ...where(call.line), depth: depth + 1 })
    }
  }
  const handlerOf = (id: string, handled: AalFlow | undefined): Place | undefined => {
    const source = sourceOf.get(id)
    const place = source && handled?.handler ? { source, ...handled.handler } : undefined
    return place && refOf(place) ? place : undefined
  }

  const first = handlerOf(architecture, flow)
  const source = sourceOf.get(architecture)
  if (first && source) {
    const names = { http: 'Caller', grpc: 'Caller', message: 'Message', schedule: 'Clock' }
    enter(join({ id: 'start', name: names[flow.kind], kind: 'start' }), first, { label: flow.timing ? `${flow.name}, ${flow.timing}` : flow.name, ...(flow.kind === 'message' || flow.kind === 'schedule' ? { async: true } : {}) }, 0)
    while (later.length > 0 && !result.cut) later.shift()!()
  }
  // What a handler without a method in the code map could not follow.
  for (const text of flow.gaps) gap(text)
  return { ...result, participants: besideTheirService([...participants.values()]) }
}

/** Services in the order they take part, each with its own classes side by side. */
function besideTheirService(participants: readonly Participant[]): Participant[] {
  const groups = new Map<string, Participant[]>()
  for (const p of participants) {
    const key = p.architecture ?? p.id
    groups.set(key, [...(groups.get(key) ?? []), p])
  }
  return [...groups.values()].flat()
}
