import { createContext, useContext } from 'react'
import { NO_ACCOUNTS, type Session } from './api'

export interface Account extends Session {
  /** False until it is known whether someone is signed in. */
  ready: boolean
  /** Why the projects in the account are not shown, if they should be. */
  problem: string | null
  /** Asks again who is signed in. */
  refresh: () => Promise<void>
  signOut: () => Promise<void>
  deleteAccount: () => Promise<void>
}

export const AccountContext = createContext<Account>({
  ready: false,
  problem: null,
  refresh: () => Promise.resolve(),
  ...NO_ACCOUNTS,
  signOut: () => Promise.resolve(),
  deleteAccount: () => Promise.resolve(),
})

export const useAccount = (): Account => useContext(AccountContext)
