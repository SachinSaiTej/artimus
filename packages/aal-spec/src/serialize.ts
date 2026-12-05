/**
 * Canonical serialization. AAL v1 serializes to pretty-printed JSON. The
 * round-trip guarantee (see tests) is semantic: `parse(serialize(doc))` yields a
 * document deep-equal to `doc`, so export → import never loses information.
 */
import type { AalDocument } from './types'
import { AAL_VERSION } from './version'
import type { AalSystem } from './types'

export function serializeAalDocument(doc: AalDocument): string {
  return JSON.stringify(doc, null, 2) + '\n'
}

/** A fresh, valid, empty document for the given system. */
export function createEmptyAalDocument(system: AalSystem): AalDocument {
  return {
    aalVersion: AAL_VERSION,
    system,
    components: [],
    connections: [],
    groups: [],
    scenarios: [],
    metadata: {},
  }
}
