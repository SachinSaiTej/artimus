import { InMemoryRepository } from '@/persistence'
import { repositoryContract } from './repository-contract'

repositoryContract('InMemoryRepository', () => new InMemoryRepository())
