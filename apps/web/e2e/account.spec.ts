import { expect, test, type Page } from '@playwright/test'

/** Stands in for the server. The real one is tested in services/api. */
async function server(page: Page, start: { signedIn: boolean; learning?: { hintSeen: boolean; done: string[] } }) {
  const state = { signedIn: start.signedIn, learning: start.learning ?? { hintSeen: false, done: [] as string[] }, calls: [] as string[] }
  await page.context().route('**/api/**', async (route) => {
    const request = route.request()
    const call = `${request.method()} ${new URL(request.url()).pathname}`
    state.calls.push(call)
    if (call === 'GET /api/session') {
      const user = { id: 'user_1', name: 'Ada Lovelace', avatarUrl: null, provider: 'github', learning: state.learning }
      return route.fulfill({ json: { user: state.signedIn ? user : null, providers: [{ id: 'google', label: 'Google' }, { id: 'github', label: 'GitHub' }] } })
    }
    if (call === 'PUT /api/me/learning') state.learning = request.postDataJSON()
    else if (call === 'POST /api/auth/sign-out' || call === 'DELETE /api/me') state.signedIn = false
    else return route.abort()
    return route.fulfill({ status: 204 })
  })
  return state
}

test('without a server there are no accounts, and everything else works', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('features-hint')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Features' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0)
})

test('signing in starts at the provider and names the address to come back to', async ({ page }) => {
  await server(page, { signedIn: false })
  await page.goto('/')
  await page.getByRole('button', { name: 'Sign in' }).click()
  const dialog = page.getByRole('dialog', { name: 'Sign in' })
  for (const [label, id] of [['Google', 'google'], ['GitHub', 'github']]) {
    await expect(dialog.getByRole('link', { name: `Continue with ${label}` })).toHaveAttribute('href', `/api/auth/${id}/start?origin=${encodeURIComponent(new URL(page.url()).origin)}`)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('a sign-in that did not work says why, once', async ({ page }) => {
  await server(page, { signedIn: false })
  await page.goto('/?signIn=cancelled')
  await expect(page.getByRole('alert')).toContainText('it was cancelled')
  expect(new URL(page.url()).search).toBe('')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('the hint is shown once per account, not once per computer', async ({ page, browser, baseURL }) => {
  const state = await server(page, { signedIn: true })
  await page.goto('/')
  await expect(page.getByTestId('features-hint')).toBeVisible()
  await expect.poll(() => state.learning.hintSeen).toBe(true)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Ada Lovelace' })).toBeVisible()
  await expect(page.getByTestId('features-hint')).toHaveCount(0)

  const second = await (await browser.newContext({ baseURL })).newPage()
  await server(second, { signedIn: true, learning: { hintSeen: true, done: ['failures'] } })
  await second.goto('/')
  await expect(second.getByRole('button', { name: 'Ada Lovelace' })).toBeVisible()
  await expect(second.getByTestId('features-hint')).toHaveCount(0)
  await second.getByRole('link', { name: 'Features' }).click()
  await expect(second.getByTestId('features-progress')).toHaveText(/^1 of/)
  await second.context().close()
})

test('examples finished before signing in go to the account', async ({ page }) => {
  const state = await server(page, { signedIn: true, learning: { hintSeen: true, done: ['zones'] } })
  await page.addInitScript(() => localStorage.setItem('artimus.learning', JSON.stringify({ done: ['failures'], hintSeen: true })))
  await page.goto('/')
  await expect.poll(() => [...state.learning.done].sort()).toEqual(['failures', 'zones'])
})

test('settings: signing out, and deleting the account after a question', async ({ page }) => {
  const state = await server(page, { signedIn: true })
  await page.goto('/')
  await page.getByRole('button', { name: 'Ada Lovelace' }).click()
  const settings = page.getByRole('dialog', { name: 'Account and settings' })
  await expect(settings).toContainText('Signed in with GitHub')
  await settings.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()

  state.signedIn = true
  await page.reload()
  await page.getByRole('button', { name: 'Ada Lovelace' }).click()
  await settings.getByRole('button', { name: 'Delete account…' }).click()
  await settings.getByRole('button', { name: 'Keep it' }).click()
  expect(state.calls).not.toContain('DELETE /api/me')
  await settings.getByRole('button', { name: 'Delete account…' }).click()
  await settings.getByRole('button', { name: 'Delete my account' }).click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  expect(state.calls).toContain('DELETE /api/me')
})
