/** Two computers are two browser contexts: nothing is shared between them but the account. */
import { readFile } from 'node:fs/promises'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { createProject } from '../e2e/helpers'
import { person, signIn } from './helpers'

const boxes = (page: Page) => page.locator('.react-flow__node')
const account = (page: Page) => page.getByRole('region', { name: 'My account' })
const here = (page: Page) => page.getByRole('region', { name: 'This browser' })
const offer = (page: Page) => page.getByRole('dialog', { name: 'Copy projects to your account' })
const status = (page: Page, text: string) => expect(page.getByText(text, { exact: true })).toBeVisible()

async function computer(browser: Browser, baseURL: string | undefined): Promise<Page> {
  return (await browser.newContext({ baseURL })).newPage()
}
async function sampleProject(page: Page, name: string) {
  await createProject(page, name)
  await page.getByRole('button', { name: 'Load sample', exact: true }).click()
  await expect(boxes(page)).toHaveCount(9)
  await page.getByTitle('Back to all projects').click()
}
async function openDesign(page: Page, project: string) {
  await account(page).getByText(project, { exact: true }).click()
  await expect(page.getByTestId('project-place')).toHaveText('Kept in your account')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(boxes(page).first()).toBeVisible()
}
async function rename(page: Page, to: string) {
  await boxes(page).first().click()
  const name = page.getByLabel('Name', { exact: true })
  await name.fill(to)
  await name.press('Enter')
  await status(page, 'Unsaved changes')
}
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true }).click()

test('the first sign-in offers a copy, and the account has it on another computer', async ({ page, browser, baseURL }) => {
  const ada = person('Ada')
  await sampleProject(page, 'Shop')
  await createProject(page, 'Private')
  await signIn(page, ada)
  await expect(offer(page)).toBeVisible()
  await offer(page).getByRole('checkbox', { name: /Private/ }).uncheck()
  await offer(page).getByRole('button', { name: 'Copy 1 project' }).click()
  await expect(page.getByRole('status')).toContainText('Copied 1 project to your account')
  await expect(account(page).getByText('Shop')).toBeVisible()
  await expect(account(page).getByText('Private')).toHaveCount(0)
  await expect(here(page).getByText('Shop')).toBeVisible()
  await expect(here(page).getByText('Private')).toBeVisible()
  // Asked once.
  await page.reload()
  await expect(account(page).getByText('Shop')).toBeVisible()
  await expect(offer(page)).toHaveCount(0)

  const laptop = await computer(browser, baseURL)
  await signIn(laptop, ada)
  await expect(offer(laptop)).toHaveCount(0)
  await openDesign(laptop, 'Shop')
  await expect(boxes(laptop)).toHaveCount(9)
  // An address of the account opens directly, after a refresh too.
  await laptop.reload()
  await expect(boxes(laptop)).toHaveCount(9)

  // Someone else sees none of it, not even with the address.
  const stranger = await computer(browser, baseURL)
  await signIn(stranger, person('Eve'))
  await expect(account(stranger).getByText('Shop')).toHaveCount(0)
  await stranger.goto(new URL(laptop.url()).hash ? `/${new URL(laptop.url()).hash}` : '/')
  await expect(stranger.getByText('Architecture not found.', { exact: false })).toBeVisible()
})

test('changed on two computers: nothing is overwritten, and mine can be kept', async ({ page, browser, baseURL }) => {
  const ada = person('Ada Two')
  await sampleProject(page, 'Shop')
  await signIn(page, ada)
  await offer(page).getByRole('button', { name: 'Copy 1 project' }).click()
  await expect(offer(page)).toHaveCount(0)
  await openDesign(page, 'Shop')
  const laptop = await computer(browser, baseURL)
  await signIn(laptop, ada)
  await openDesign(laptop, 'Shop')

  await rename(laptop, 'From the laptop')
  await save(laptop)
  await status(laptop, 'Saved')

  await rename(page, 'From the desktop')
  await save(page)
  const conflict = page.getByRole('dialog', { name: 'Changed somewhere else' })
  await expect(conflict).toBeVisible()
  await conflict.getByRole('button', { name: 'Decide later' }).click()
  await expect(boxes(page).filter({ hasText: 'From the desktop' })).toBeVisible()
  await save(page)
  await conflict.getByRole('button', { name: 'Keep mine as a copy' }).click()
  await expect(page.getByText('(my copy)', { exact: false }).first()).toBeVisible()
  await expect(boxes(page).filter({ hasText: 'From the desktop' })).toBeVisible()

  // The laptop's one is untouched, and saving twice in a row there is no conflict with itself.
  await rename(laptop, 'Laptop again')
  await save(laptop)
  await status(laptop, 'Saved')
  await laptop.reload()
  await expect(boxes(laptop).filter({ hasText: 'Laptop again' })).toBeVisible()
})

test('changed on two computers: the newer one can be loaded', async ({ page, browser, baseURL }) => {
  const ada = person('Ada Three')
  await sampleProject(page, 'Shop')
  await signIn(page, ada)
  await offer(page).getByRole('button', { name: 'Copy 1 project' }).click()
  await openDesign(page, 'Shop')
  const laptop = await computer(browser, baseURL)
  await signIn(laptop, ada)
  await openDesign(laptop, 'Shop')
  await rename(laptop, 'Newer')
  await save(laptop)
  await status(laptop, 'Saved')
  await rename(page, 'Older')
  await save(page)
  await page.getByRole('button', { name: 'Load the newer one, and lose my changes' }).click()
  await expect(boxes(page).filter({ hasText: 'Newer' })).toBeVisible()
  await rename(page, 'On top')
  await save(page)
  await status(page, 'Saved')
})

test('an edit made while a save is on its way is kept and saved next', async ({ page }) => {
  await sampleProject(page, 'Shop')
  await signIn(page, person('Slow'))
  await offer(page).getByRole('button', { name: 'Copy 1 project' }).click()
  await openDesign(page, 'Shop')
  await page.route('**/document', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await rename(page, 'First')
  await save(page)
  await status(page, 'Saving…')
  const name = page.getByLabel('Name', { exact: true })
  await name.fill('Second')
  await name.press('Enter')
  await status(page, 'Unsaved changes')
  await expect(boxes(page).filter({ hasText: 'Second' })).toBeVisible()
  // Leaving saves it, after the one that is still running.
  await page.getByTitle('Back to all projects').click()
  await expect(account(page)).toBeVisible()
  await openDesign(page, 'Shop')
  await expect(boxes(page).filter({ hasText: 'Second' })).toBeVisible()
})

test('when the account does not answer, work is not lost and this browser still works', async ({ page }) => {
  await sampleProject(page, 'Shop')
  await signIn(page, person('Offline'))
  await offer(page).getByRole('button', { name: 'Copy 1 project' }).click()
  await openDesign(page, 'Shop')
  await rename(page, 'Precious')
  await page.route('**/api/**', (route) => route.abort())
  await page.getByTitle('Back to all projects').click()
  await expect(page.getByRole('alert')).toContainText('Not saved. Your account cannot be reached right now.')
  await expect(boxes(page).filter({ hasText: 'Precious' })).toBeVisible()
  await page.unroute('**/api/**')
  await save(page)
  await status(page, 'Saved')

  await page.route('**/api/**', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Your account cannot be reached right now. The projects in it are not shown.')
  await expect(page.getByText('Shop', { exact: true }).first()).toBeVisible()
  await page.unroute('**/api/**')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(account(page).getByText('Shop')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('projects in either place: create, copy back, delete, download, and sign out', async ({ page }) => {
  await signIn(page, person('Owner'))
  await expect(offer(page)).toHaveCount(0)
  await page.getByTitle('New project in my account').click()
  await page.getByPlaceholder('Project name').fill('Cloud')
  await page.getByPlaceholder('Project name').press('Enter')
  await account(page).getByText('Cloud').click()
  await page.getByRole('button', { name: 'Load sample', exact: true }).click()
  await expect(boxes(page)).toHaveCount(9)
  await page.getByTitle('Back to all projects').click()
  await account(page).getByText('Cloud').click()
  await page.getByRole('button', { name: 'Copy to this browser' }).click()
  await expect(here(page).getByText('Cloud')).toBeVisible()

  await page.getByRole('button', { name: 'Owner' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download all my data' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^artimus-account-/)
  const data = JSON.parse(await readFile(await file.path(), 'utf8')) as { account: { name: string }; projects: unknown[]; architectures: unknown[] }
  expect(data.account.name).toBe('Owner')
  expect([data.projects.length, data.architectures.length]).toEqual([1, 1])
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await account(page).getByText('Cloud').click()
  let question = ''
  page.once('dialog', (dialog) => {
    question = dialog.message()
    void dialog.accept()
  })
  await page.getByRole('button', { name: 'Delete project…' }).click()
  await expect(account(page).getByText('Cloud')).toHaveCount(0)
  expect(question).toBe('Delete "Cloud" and its 1 design from your account? This cannot be undone.')
  await expect(here(page).getByText('Cloud')).toBeVisible()

  await page.getByRole('button', { name: 'Owner' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('region', { name: 'Projects' }).getByText('Cloud')).toBeVisible()
  await expect(account(page)).toHaveCount(0)
})
