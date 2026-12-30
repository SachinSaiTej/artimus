/** Backup and restore, the command palette, decision notes, and the calculator. */
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { SAMPLE_COMPONENT_COUNT, createProject, nodes, openSample } from './helpers'

const palette = (page: Page) => page.getByRole('dialog', { name: 'Commands' })
async function command(page: Page, text: string) {
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox', { name: 'Search commands' }).fill(text)
}
async function backUp(page: Page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Back up' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^artimus-backup-\d{4}-\d\d-\d\d\.json$/)
  return file.path()
}
async function restore(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await (await chooser).setFiles(file)
}

test('a backup brings everything back in another browser, and never replaces anything', async ({ page, browser }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Snapshots' }).click()
  await page.getByPlaceholder(/label|name/i).last().fill('First version')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Projects' }).click()
  const file = await backUp(page)
  await expect(page.getByRole('status')).toContainText('Backed up 1 project and 1 design')

  const context = await browser.newContext()
  const other = await context.newPage()
  await other.goto('/')
  const text = await readFile(file, 'utf8')
  await restore(other, { name: 'cut.json', mimeType: 'application/json', buffer: Buffer.from(text.slice(0, -50)) })
  await expect(other.getByText(/Restore failed, nothing was added.*not valid JSON/)).toBeVisible()

  await restore(other, file)
  const dialog = other.getByRole('dialog', { name: 'Restore a backup' })
  await expect(dialog).toContainText('1 project, 1 design, 1 snapshot, and 0 saved runs')
  await dialog.getByRole('button', { name: 'Restore 1 project' }).click()
  await expect(other.getByRole('status')).toContainText('Restored 1 project and 1 design')
  await command(other, 'checkout')
  await other.keyboard.press('Enter')
  await expect(nodes(other)).toHaveCount(SAMPLE_COMPONENT_COUNT)
  await other.getByRole('button', { name: 'Snapshots' }).click()
  await expect(other.getByText('First version')).toBeVisible()
  await context.close()

  // The same browser: nothing to do, until something changed.
  await restore(page, file)
  const again = page.getByRole('dialog', { name: 'Restore a backup' })
  await expect(again).toContainText('There is nothing to restore')
  await again.getByRole('button', { name: 'Close' }).click()
  await page.getByTitle('Rename').first().click()
  await page.keyboard.type('Renamed')
  await page.keyboard.press('Enter')
  await restore(page, file)
  await again.getByRole('button', { name: 'Add as copies' }).click()
  await expect(page.getByText('E2E Project (from backup)').first()).toBeVisible()
})

test('the command palette finds, adds, and opens, by keyboard alone', async ({ page }) => {
  await openSample(page)
  await command(page, 'orders db')
  await expect(palette(page).getByRole('option').first()).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(palette(page)).toBeHidden()
  await expect(page.getByLabel('Name')).toHaveValue('Orders DB')

  await command(page, 'add search index')
  await page.keyboard.press('Enter')
  await expect(nodes(page)).toHaveCount(SAMPLE_COMPONENT_COUNT + 1)

  // Leaving saves first.
  await command(page, 'all projects')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Back up' })).toBeVisible()
  await command(page, 'zzz')
  await expect(palette(page)).toContainText('Nothing matches')
  await page.keyboard.press('Escape')
  await expect(palette(page)).toBeHidden()
  await command(page, 'checkout')
  await page.keyboard.press('Enter')
  await expect(nodes(page)).toHaveCount(SAMPLE_COMPONENT_COUNT + 1)
})

test('a decision note is saved, marked, undone, and shared only when asked', async ({ page }) => {
  await openSample(page)
  await nodes(page).filter({ hasText: 'Orders DB' }).click()
  await page.getByLabel('Why this?').fill('Orders need transactions')
  // Clicking another component must keep the text, and keep it on the right one.
  await nodes(page).filter({ hasText: 'Orders Service' }).click()
  await expect(page.getByLabel('Why this?')).toHaveValue('')
  const mark = nodes(page).filter({ hasText: 'Orders DB' }).getByLabel('Has a decision note')
  await expect(mark).toBeVisible()
  await expect(page.getByLabel('Has a decision note')).toHaveCount(1)

  await page.getByRole('button', { name: 'Share' }).click()
  const share = page.getByRole('dialog', { name: 'Share' })
  const link = share.getByLabel('Link')
  const without = await link.inputValue()
  await share.getByLabel('Also include your decision notes').check()
  await expect(link).not.toHaveValue(without)
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(mark).toBeVisible()
  await nodes(page).filter({ hasText: 'Orders DB' }).click()
  await expect(page.getByLabel('Why this?')).toHaveValue('Orders need transactions')
  await page.getByLabel('Why this?').fill('')
  await page.getByLabel('Name').focus()
  await expect(mark).toHaveCount(0)
  await page.getByTitle('Undo (⌘Z)').click()
  await expect(mark).toBeVisible()
})

test('the calculator works out the load and simulates it', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Calculator' }).click()
  const dialog = page.getByRole('dialog', { name: 'Calculator' })
  await expect(dialog.getByTestId('estimate-peak')).toContainText('694 / s')
  await dialog.getByLabel('Users per day').fill('10000000')
  await expect(dialog.getByTestId('estimate-peak')).toContainText('6.94 K / s')
  await dialog.getByRole('button', { name: 'Simulate 6,945 requests/s' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByLabel('Arrival rate (requests / sec)')).toHaveValue('6945')
  await expect(page.getByText('Throughput', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Work it out from your users' }).click()
  await expect(dialog.getByLabel('Users per day')).toHaveValue('10000000')
})

test('shortcuts stay quiet while a question is open', async ({ page }) => {
  await createProject(page)
  await page.getByRole('button', { name: /Templates/ }).first().click()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(palette(page)).toHaveCount(0)
})
