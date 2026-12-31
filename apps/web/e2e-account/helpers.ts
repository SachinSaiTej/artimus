import { expect, type Page } from '@playwright/test'
import { AccountRepository } from '../src/persistence/account-repository'

const PROVIDER = 'http://127.0.0.1:4176'

export interface Person {
  id: number
  name: string
}
/** Someone new each time. */
export const person = (name: string): Person => ({ id: Math.floor(Math.random() * 2 ** 40), name })

const next = (who: Person) => fetch(`${PROVIDER}/next-user`, { method: 'POST', body: JSON.stringify(who) })

export async function signIn(page: Page, who: Person): Promise<void> {
  await next(who)
  await page.goto('/')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: 'Continue with GitHub' }).click()
  await expect(page.getByRole('button', { name: who.name })).toBeVisible()
}

/** Signs in without a browser, following the redirects one by one. */
export async function signInByHand(app: string): Promise<{ repo: AccountRepository; cookie: string }> {
  await next(person('Contract'))
  let cookie = ''
  let url = `${app}/api/auth/github/start`
  for (let step = 0; step < 3; step++) {
    const response = await fetch(url, { redirect: 'manual', headers: { cookie } })
    const set = response.headers.getSetCookie().map((c) => c.split(';')[0]!)
    if (set.length > 0) cookie = set.join('; ')
    url = new URL(response.headers.get('location')!, url).href
  }
  const session = (await (await fetch(`${app}/api/session`, { headers: { cookie } })).json()) as { user: { id: string } }
  return { cookie, repo: new AccountRepository(session.user.id, (path, init) => fetch(app + path, { ...init, headers: { ...init.headers, cookie } })) }
}
