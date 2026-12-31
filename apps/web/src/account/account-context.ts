import { createContext, useContext } from 'react'
import { NO_ACCOUNTS, type Session } from './api'

export interface Account extends Session {
  /** False until it is known whether someone is signed in. */
  ready: boolean
  signOut: () => Promise<void>
  deleteAccount: () => Promise<void>
}

export const AccountContext = createContext<Account>({
  ready: false,
  ...NO_ACCOUNTS,
  signOut: () => Promise.resolve(),
  deleteAccount: () => Promise.resolve(),
})

export const useAccount = (): Account => useContext(AccountContext)
