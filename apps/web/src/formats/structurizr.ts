/**
 * C4 export, as Structurizr DSL (the text format of C4's creator): clients become
 * people, parts become containers of one software system, and what lies outside the
 * design becomes a software system of its own.
 */
import { getComponentTypeDef, technologies, type AalComponent, type AalDocument } from '@artimus/aal-spec'

const OUTSIDE = /^(external_service|third_party_api)$/
const TAG: Record<string, string> = { relational_database: 'Database', nosql_database: 'Database', search_index: 'Database', cache: 'Database', object_storage: 'Database', message_queue: 'Queue', event_stream: 'Queue' }

const text = (value: string): string => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ').trim()}"`
const isOutside = (c: AalComponent): boolean => OUTSIDE.test(c.type) || c.metadata.outside === true

export function toStructurizr(doc: AalDocument): string {
  const technology = technologies(doc)
  const idOf = new Map(doc.components.map((c, i) => [c.id, `c${i + 1}`]))
  // Names must be unique among their neighbours.
  const taken = new Set([doc.system.name.toLowerCase()])
  const nameOf = new Map(doc.components.map((c) => {
    let name = c.name.trim() || c.id
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${c.name} ${n}`
    taken.add(name.toLowerCase())
    return [c.id, name]
  }))
  const people = doc.components.filter((c) => c.type === 'client')
  const outside = doc.components.filter((c) => c.type !== 'client' && isOutside(c))
  const inside = doc.components.filter((c) => c.type !== 'client' && !isOutside(c))

  const relations: string[] = []
  const seen = new Set<string>()
  for (const k of doc.connections) {
    const [from, to] = [idOf.get(k.from), idOf.get(k.to)]
    if (!from || !to || from === to) continue
    const verb = k.type === 'asynchronous' ? 'Sends to' : k.type === 'replication' ? 'Copies to' : 'Calls'
    const key = `${from} ${to} ${verb}`
    if (seen.has(key)) continue
    seen.add(key)
    relations.push(`        ${from} -> ${to} ${text(verb)} ${text(k.protocol ?? '')}${k.type === 'asynchronous' ? ' "Asynchronous"' : ''}`)
  }
  return [
    `workspace ${text(doc.system.name)}${doc.system.description ? ` ${text(doc.system.description)}` : ''} {`,
    '    model {',
    ...people.map((c) => `        ${idOf.get(c.id)} = person ${text(nameOf.get(c.id)!)}`),
    ...outside.map((c) => `        ${idOf.get(c.id)} = softwareSystem ${text(nameOf.get(c.id)!)} "" "External"`),
    `        system = softwareSystem ${text(doc.system.name)} {`,
    ...inside.map((c) => `            ${idOf.get(c.id)} = container ${text(nameOf.get(c.id)!)} "" ${text(technology.get(c.id)?.label ?? getComponentTypeDef(c.type)?.label ?? c.type)}${TAG[c.type] ? ` "${TAG[c.type]}"` : ''}`),
    '        }',
    ...relations,
    '    }',
    '    views {',
    '        systemContext system "Context" {',
    '            include *',
    '            autoLayout lr',
    '        }',
    '        container system "Containers" {',
    '            include *',
    '            autoLayout lr',
    '        }',
    '        styles {',
    '            element "Person" {',
    '                shape Person',
    '            }',
    '            element "Database" {',
    '                shape Cylinder',
    '            }',
    '            element "Queue" {',
    '                shape Pipe',
    '            }',
    '            element "External" {',
    '                background #888888',
    '            }',
    '            relationship "Relationship" {',
    '                style solid',
    '            }',
    '            relationship "Asynchronous" {',
    '                style dashed',
    '            }',
    '        }',
    '    }',
    '}',
    '',
  ].join('\n')
}
