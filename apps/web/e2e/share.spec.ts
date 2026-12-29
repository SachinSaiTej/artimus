import { expect, test } from '@playwright/test'
import { edges, nodes, openSample, SAMPLE_COMPONENT_COUNT, SAMPLE_CONNECTION_COUNT } from './helpers'

test('a share link opens read-only in another browser, can be simulated, and can be copied', async ({ page, browser }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Share' }).click()
  await expect(page.getByRole('dialog', { name: 'Share' })).toContainText('Anyone with the link')
  const url = await page.getByLabel('Link', { exact: true }).inputValue()
  expect(url).toContain('#/share/1.')

  // A fresh context has no saved projects, like someone else's browser.
  const context = await browser.newContext()
  const guest = await context.newPage()
  await guest.goto(url)
  await expect(nodes(guest)).toHaveCount(SAMPLE_COMPONENT_COUNT)
  await expect(edges(guest)).toHaveCount(SAMPLE_CONNECTION_COUNT)

  await expect(guest.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
  await expect(guest.getByRole('button', { name: 'Snapshots' })).toHaveCount(0)
  await nodes(guest).first().click()
  await expect(guest.getByLabel('Name', { exact: true })).toBeDisabled()
  await guest.keyboard.press('Delete')
  await guest.keyboard.press('ControlOrMeta+d')
  await expect(nodes(guest)).toHaveCount(SAMPLE_COMPONENT_COUNT)

  await guest.getByRole('button', { name: 'Simulate' }).click()
  await guest.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(guest.getByTestId('cost-total')).toBeVisible()
  await expect(guest.getByRole('button', { name: 'Save run' })).toHaveCount(0)

  await guest.getByRole('button', { name: 'Save a copy' }).click()
  await expect(guest).toHaveURL(/#\/architectures\//)
  await nodes(guest).first().click()
  await expect(guest.getByLabel('Name', { exact: true })).toBeEnabled()
  await guest.getByRole('button', { name: 'Projects' }).click()
  await expect(guest.getByText('Shared with me').first()).toBeVisible()
  await context.close()
})

test('a damaged share link explains itself', async ({ page }) => {
  await page.goto('/#/share/1.broken')
  await expect(page.getByRole('alert')).toContainText('damaged or incomplete')
  await page.getByRole('button', { name: 'Go to my projects' }).click()
  await expect(page.getByText('System Design Studio')).toBeVisible()
})
