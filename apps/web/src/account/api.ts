/** The account part of the server in services/api. It is optional: without it, everything stays in the browser. */
import { z } from 'zod'
import type { Learning } from '../persistence/learning'

const sessionSchema = z.object({
  user: z
    .object({
      id: z.string(),
      name: z.string(),
      avatarUrl: z.string().startsWith('https://').nullable(),
      provider: z.string().nullable(),
      learning: z.object({ hintSeen: z.boolean(), done: z.array(z.string()) }),
    })
    .nullable(),
  providers: z.array(z.object({ id: z.string(), label: z.string() })),
  /** Set when there was no answer at all: whether someone is signed in is not known. */
  unreachable: z.boolean().optional(),
})

export type Session = z.infer<typeof sessionSchema>
export type User = NonNullable<Session['user']>

export const NO_ACCOUNTS: Session = { user: null, providers: [], unreachable: true }

/** Who is signed in, and how to sign in. No server, or one that does not answer, means no accounts. */
export async function fetchSession(): Promise<Session> {
  try {
    const response = await fetch('/api/session', { signal: AbortSignal.timeout(5000) })
    // A static host answers every address with the app itself, which is not JSON.
    if (!response.ok || !response.headers.get('content-type')?.includes('json')) return NO_ACCOUNTS
    const session = sessionSchema.safeParse(await response.json())
    return session.success ? session.data : NO_ACCOUNTS
  } catch {
    return NO_ACCOUNTS
  }
}

async function change(method: string, path: string, body?: unknown): Promise<void> {
  const response = await fetch(path, {
    method,
    signal: AbortSignal.timeout(10_000),
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`)
}

export const signOut = (): Promise<void> => change('POST', '/api/auth/sign-out')
export const deleteAccount = (): Promise<void> => change('DELETE', '/api/me')
export const saveLearning = (learning: Learning): Promise<void> => change('PUT', '/api/me/learning', learning)

/** Names this address, because designs in the browser belong to it: 127.0.0.1 and localhost do not share them. */
export function signInUrl(providerId: string): string {
  return `/api/auth/${encodeURIComponent(providerId)}/start?origin=${encodeURIComponent(location.origin)}`
}

export type SignInResult = 'ok' | 'cancelled' | 'expired' | 'failed'

// Remembers that there is an account, so that its projects do not just vanish while the server is down.
const SIGNED_IN = 'artimus.signed-in'
const OFFERED = 'artimus.copy-offered'

function remember(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Not remembered; nothing else depends on it.
  }
}
function recall(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export const wasSignedIn = (): boolean => recall(SIGNED_IN) !== null
export const rememberSignedIn = (signedIn: boolean): void => remember(SIGNED_IN, signedIn ? 'yes' : null)

/** Whether copying this browser's projects was offered to this user here. It is offered once. */
export const wasCopyOffered = (userId: string): boolean => (recall(OFFERED) ?? '').split(' ').includes(userId)
export const rememberCopyOffered = (userId: string): void => remember(OFFERED, `${recall(OFFERED) ?? ''} ${userId}`.trim())

/** How the sign-in that just came back ended. Taken out of the address, so a refresh does not repeat it. */
export function takeSignInResult(): SignInResult | null {
  const url = new URL(location.href)
  const result = url.searchParams.get('signIn')
  if (result === null) return null
  url.searchParams.delete('signIn')
  history.replaceState(history.state, '', url)
  return result === 'ok' || result === 'cancelled' || result === 'expired' ? result : 'failed'
}
