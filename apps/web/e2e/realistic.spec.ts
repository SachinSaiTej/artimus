/** Request types, changing traffic, autoscaling, and suggested fixes. */
import { expect, test, type Page } from '@playwright/test'
import { SAMPLE_COMPONENT_COUNT, nodes, openSample } from './helpers'

const simulate = (page: Page) => page.getByRole('button', { name: 'Simulate' }).click()
const rate = (page: Page, value: number) => page.getByLabel(/Arrival rate/).fill(String(value))
const rows = (page: Page) => page.getByTestId('request-type')
const node = (page: Page, name: string) => nodes(page).filter({ hasText: name })

async function run(page: Page) {
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByText(/simulated · first/)).toBeVisible({ timeout: 30_000 })
}

test('request types send each share down its own path, and stay with the design', async ({ page }) => {
  await openSample(page)
  await simulate(page)
  const add = page.getByLabel('Add a request type')
  await add.selectOption({ label: 'New, then choose its path' })
  await rows(page).first().getByLabel('Name').fill('View product')
  await page.keyboard.press('Enter')
  await rows(page).first().getByRole('checkbox', { name: 'Orders Service → Orders DB' }).uncheck()
  await rows(page).first().getByRole('checkbox', { name: 'Orders Service → Fulfilment Queue' }).uncheck()
  await add.selectOption({ label: 'New, then choose its path' })
  await rows(page).nth(1).getByLabel('Name').fill('Place order')
  await rows(page).nth(1).getByLabel(/^Share/).fill('25')
  await page.keyboard.press('Enter')
  await expect(rows(page).first()).toContainText('80% of requests')
  await expect(rows(page).nth(1)).toContainText('20% of requests')

  const results = page.getByTestId('type-results')
  await expect(results.getByRole('row', { name: /View product/ })).toContainText('800 rps')
  await expect(results.getByRole('row', { name: /Place order/ })).toContainText('200 rps')

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.reload()
  await simulate(page)
  await expect(rows(page)).toHaveCount(2)
  await page.getByRole('button', { name: 'Remove Place order' }).click()
  await expect(rows(page)).toHaveCount(1)
  await page.getByTitle(/^Undo/).click()
  await expect(rows(page)).toHaveCount(2)
})

test('a spike makes autoscaling add copies, and a scenario remembers it', async ({ page }) => {
  await openSample(page)
  await node(page, 'Orders Service').click()
  await page.getByLabel(/^Autoscaling/).check()
  await page.getByLabel('A new copy starts in (s)').fill('5')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('autoscaling')).toContainText('One copy handles 2000 requests/s')

  await simulate(page)
  await page.getByRole('radio', { name: 'Stochastic' }).click()
  await rate(page, 500)
  await page.getByLabel('Traffic shape').selectOption({ label: 'Sudden spike' })
  await expect(page.getByLabel('Duration (s)')).toHaveValue('180')
  await page.getByLabel('Peak (times)').fill('5')
  await run(page)
  await expect(page.getByTestId('chart-copies')).toContainText('Orders Service')
  await expect(page.getByTestId('chart-throughput')).toContainText('arriving')
  await expect(page.getByTestId('stochastic-drilldown')).toContainText(/Copies min \/ max \/ average1 \/ [2-4]/)

  await page.getByTitle(/^Save the current workload/).click()
  await page.getByPlaceholder('Scenario name').fill('Sale')
  await page.keyboard.press('Enter')
  await page.getByLabel('Traffic shape').selectOption({ label: 'Steady' })
  await page.getByRole('radio', { name: 'Analytical' }).click()
  await page.getByTitle('Apply', { exact: true }).last().click()
  await expect(page.getByLabel('Traffic shape')).toHaveValue('spike')
  await expect(page.getByLabel('Peak (times)')).toHaveValue('5')
})

test('a fix is tried first, applied in one step, and can be undone', async ({ page }) => {
  await openSample(page)
  await simulate(page)
  await rate(page, 100)
  await expect(page.getByRole('button', { name: 'How do I fix this?' })).toHaveCount(0)
  await rate(page, 5000)
  await page.getByRole('button', { name: 'How do I fix this?' }).click()
  const best = page.getByTestId('fix').first()
  await expect(best).toContainText('Run more copies of')
  await expect(best.getByRole('row', { name: /Answered/ })).toContainText('100%')
  await best.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByText('Healthy')).toBeVisible()
  await page.getByTitle(/^Undo/).click()
  await expect(page.getByText('Saturated', { exact: true })).toBeVisible()
  await expect(nodes(page)).toHaveCount(SAMPLE_COMPONENT_COUNT)

  // The same in stochastic mode, where every fix is a run of its own.
  await page.getByRole('radio', { name: 'Stochastic' }).click()
  await rate(page, 2500)
  await page.getByLabel('Duration (s)').fill('10')
  await run(page)
  await page.getByRole('button', { name: 'How do I fix this?' }).click()
  await expect(page.getByTestId('fix').first()).toContainText('Latency p95', { timeout: 30_000 })
})
