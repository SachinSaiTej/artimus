// Polyfill IndexedDB in the Node test environment before anything imports idb.
import 'fake-indexeddb/auto'
import { IndexedDbRepository } from '@/persistence'
import { repositoryContract } from './repository-contract'

// Fresh database name per repo instance keeps each test isolated.
repositoryContract(
  'IndexedDbRepository',
  () => new IndexedDbRepository(`test-${crypto.randomUUID()}`),
)
