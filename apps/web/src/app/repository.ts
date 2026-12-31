/** The one place where the app decides where designs are stored: this browser, and the account of whoever is signed in. */
import { AccountRepository } from '../persistence/account-repository'
import { IndexedDbRepository } from '../persistence/indexeddb-repository'
import { PlacesRepository } from '../persistence/places-repository'

let reportProblem: (message: string | null) => void = () => {}

export const repository = new PlacesRepository(new IndexedDbRepository('artimus'), (message) => reportProblem(message))

/** Null: nobody is signed in. */
export function connectAccount(userId: string | null): void {
  repository.setAccount(userId === null ? null : new AccountRepository(userId))
}

/** Hears when the projects in the account could not be listed, and null when they could again. */
export function onAccountProblem(listener: (message: string | null) => void): () => void {
  reportProblem = listener
  return () => (reportProblem = () => {})
}
