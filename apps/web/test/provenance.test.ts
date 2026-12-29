import { describe, it, expect } from 'vitest'
import { readIngest } from '@/editor/provenance'
import { componentToNode } from '@/editor/aal-mapping'

describe('readIngest', () => {
  it('returns null for hand-made entities', () => {
    expect(readIngest({})).toBeNull()
  })

  it('reads provenance, stale, synthetic, type conflicts, and assumed config defensively', () => {
    const view = readIngest({
      source: { file: 'compose.yaml', line: 20, detector: 'compose', confidence: 0.9, evidence: 'image matched' },
      ingest: { key: 'compose:compose.yaml#db', stale: true, detectedType: 'cache', assumedConfig: ['capacityRps', 7] },
    })
    expect(view).toEqual({
      source: { file: 'compose.yaml', line: 20, detector: 'compose', confidence: 0.9, evidence: 'image matched' },
      stale: true,
      synthetic: false,
      unreached: false,
      detectedType: 'cache',
      assumedConfig: ['capacityRps'],
    })
    expect(readIngest({ source: 'garbage', ingest: { synthetic: true } })).toMatchObject({ source: null, synthetic: true })
  })

  it('flags stale components on the canvas', () => {
    const node = componentToNode({
      id: 'a', type: 'service', name: 'A', position: { x: 0, y: 0 }, config: {}, metadata: { ingest: { stale: true } },
    })
    expect(node.data.stale).toBe(true)
    expect(componentToNode({ id: 'b', type: 'service', name: 'B', position: { x: 0, y: 0 }, config: {}, metadata: {} }).data.stale).toBeUndefined()
  })

  it('reads a connection no API uses', () => {
    expect(readIngest({ source: { file: 'old.py', line: 3 }, unreached: true })?.unreached).toBe(true)
  })
})
