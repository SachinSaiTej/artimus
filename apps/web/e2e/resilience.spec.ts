import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { createProject, nodes } from './helpers'

const FILE = path.resolve(import.meta.dirname, '../../../examples/retry-storm.aal.json')

async function selectPaymentsConnection(page: Page) {
  await page.getByTestId('rf__edge-checkout-payments').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('resilience')).toBeVisible()
}

async function runOutage(page: Page) {
  await page.getByRole('button', { name: 'Simulate' }).click()
  await page.getByRole('radio', { name: 'Stochastic' }).click()
  await page.getByTitle('Apply', { exact: true }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByTestId('stochastic-results')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled({ timeout: 20_000 })
}

const errorRate = async (page: Page) => Number((await page.getByTestId('stochastic-results').getByText(/^[\d.]+%$/).first().textContent())!.replace('%', ''))

test('a retry storm outlasts the outage, and a circuit breaker ends it', async ({ page }) => {
  await createProject(page)
  await page.locator('input[type="file"]').setInputFiles(FILE)
  await expect(nodes(page)).toHaveCount(3)

  await runOutage(page)
  expect(await errorRate(page)).toBeGreaterThan(60)
  await expect(page.getByTestId('chart-retries')).toBeVisible()
  await expect(page.getByTestId('failing-connections')).toContainText('Checkout API → Payments')

  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await selectPaymentsConnection(page)
  await page.getByLabel(/Circuit breaker/).check()
  await expect(page.getByLabel('Stays open (s)')).toHaveAttribute('placeholder', '5')

  await runOutage(page)
  expect(await errorRate(page)).toBeLessThan(25)
  await expect(page.getByTestId('failing-connections')).toContainText(/Breaker opened/)
})

test('resilience settings save, undo, and hide on connections nobody waits for', async ({ page }) => {
  await createProject(page)
  await page.locator('input[type="file"]').setInputFiles(FILE)
  await selectPaymentsConnection(page)
  await page.getByLabel(/^Optional/).check()
  await page.getByLabel(/Circuit breaker/).check()
  await page.getByLabel('Opens at failed calls (%)').fill('30')
  await page.getByLabel('Opens at failed calls (%)').press('Enter')
  await page.getByTitle(/^Undo/).click()
  await selectPaymentsConnection(page)
  await expect(page.getByLabel('Opens at failed calls (%)')).toHaveValue('')
  await page.getByTitle(/^Redo/).click()
  await selectPaymentsConnection(page)
  await expect(page.getByLabel('Opens at failed calls (%)')).toHaveValue('30')

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.reload()
  await selectPaymentsConnection(page)
  await expect(page.getByLabel(/^Optional/)).toBeChecked()
  await expect(page.getByLabel('Opens at failed calls (%)')).toHaveValue('30')

  await page.getByLabel('Type').selectOption('asynchronous')
  await expect(page.getByTestId('resilience')).toHaveCount(0)
  await expect(page.getByText(/Nobody waits for the answer/)).toBeVisible()
})
