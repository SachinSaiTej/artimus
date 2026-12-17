/** Single place the app constructs its persistence. Swap the impl here (or inject
 * a FastAPI-backed one later) without touching any view. */
import { IndexedDbRepository } from '../persistence/indexeddb-repository'
import type { ArtimusRepository } from '../persistence/repository'

export function createRepository(): ArtimusRepository {
  return new IndexedDbRepository('artimus')
}
