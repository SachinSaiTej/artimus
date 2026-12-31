/** Knows who is signed in, and keeps what they have learned in step with the account. */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { addLearning, onLearningChange, readLearning } from '../persistence/learning'
import { connectAccount, onAccountProblem } from '../app/repository'
import { AccountContext } from './account-context'
import { deleteAccount, fetchSession, NO_ACCOUNTS, rememberSignedIn, saveLearning, signOut, wasSignedIn, type Session, type User } from './api'

export function AccountProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)

  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => onAccountProblem(setProblem), [])

  const refresh = useCallback(async () => {
    const next = await fetchSession()
    if (next.unreachable) setProblem(wasSignedIn() ? 'Your account cannot be reached right now.' : null)
    else {
      setProblem(null)
      rememberSignedIn(next.user !== null)
    }
    // Before anyone lists projects.
    connectAccount(next.user?.id ?? null)
    // Before anyone looks: the hint must not come back on a second computer.
    if (next.user) addLearning(next.user.learning)
    setSession(next)
  }, [])
  useEffect(() => void refresh(), [refresh])
  useSavedLearning(session?.user ?? null)

  const account = useMemo(
    () => ({
      ready: session !== null,
      ...(session ?? NO_ACCOUNTS),
      problem,
      refresh,
      signOut: () => signOut().then(refresh),
      deleteAccount: () => deleteAccount().then(refresh),
    }),
    [session, problem, refresh],
  )
  return <AccountContext value={account}>{children}</AccountContext>
}

function useSavedLearning(user: User | null) {
  useEffect(() => {
    if (!user) return
    let saved = user.learning
    const save = () => {
      const now = readLearning()
      if ((saved.hintSeen || !now.hintSeen) && now.done.every((id) => saved.done.includes(id))) return
      const before = saved
      saved = now
      // It stays in this browser, and goes along with the next change or the next visit.
      saveLearning(now).catch(() => (saved = before))
    }
    save()
    return onLearningChange(save)
  }, [user])
}
