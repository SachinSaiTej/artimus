import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createProject, nodes, openSample } from './helpers'

const SHOP = path.resolve(import.meta.dirname, '../../../examples/from-code/shop.aal.json')
const impact = (page: Page) => page.getByTestId('impact')

async function openProject(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open the sample project' }).click()
  await expect(page.locator('[data-kind="service"]')).toHaveCount(6)
}

test('a method shows every API, job, and service that depends on it', async ({ page }) => {
  await openProject(page)
  await page.locator('[data-kind="service"]').filter({ hasText: 'order-service' }).dblclick()
  await page.locator('[data-code-node="unit"]').filter({ hasText: 'OrderService' }).dblclick()
  await page.getByRole('region', { name: 'Code' }).getByRole('button', { name: 'place(request)', exact: true }).click()
  await page.getByTestId('method-details').getByRole('button', { name: 'What does a change affect?' }).click()
  await expect(impact(page)).toContainText('OrderService.place()')
  await expect(impact(page)).toContainText('/api/orders')
  await expect(impact(page)).toContainText('receives order.placed from order-service')
  await expect(page.locator('[data-kind="service"][data-path="on"]').first()).toBeVisible()
})

test('a database shows what uses it on the diagram, and Esc lets go', async ({ page }) => {
  await openProject(page)
  await page.locator('[data-kind="service"]').filter({ hasText: 'catalog-service' }).click()
  await page.getByRole('button', { name: 'Open this service' }).click()
  await nodes(page).filter({ hasText: 'catalog-cache' }).click()
  await page.getByRole('button', { name: 'What does a change affect?' }).click()
  await expect(impact(page)).toContainText('/api/products/{sku}')
  await expect(impact(page)).toContainText('calls GET /api/products/{sku} of catalog-service')
  await expect(page.locator('.react-flow__edge.on-path').first()).toBeAttached()
  await page.keyboard.press('Escape')
  await expect(impact(page)).toHaveCount(0)
})

test('differences with the code are accepted one by one and can be undone', async ({ page }) => {
  await createProject(page)
  await page.locator('input[type="file"]').first().setInputFiles(SHOP)
  await page.getByText('shop', { exact: true }).first().click()
  await expect(nodes(page)).toHaveCount(8)
  await nodes(page).filter({ hasText: 'orders-db' }).click()
  await page.keyboard.press('Delete')
  await expect(nodes(page)).toHaveCount(7)

  await page.getByRole('button', { name: 'Compare with the code' }).click()
  await page.getByLabel('File from npm run ingest').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{') })
  await expect(page.getByTestId('drift').getByRole('alert')).toContainText('not a valid AAL file')
  await page.getByLabel('File from npm run ingest').setInputFiles({ name: 'new.aal.json', mimeType: 'application/json', buffer: readFileSync(SHOP) })
  await expect(page.getByTestId('drift-item')).toHaveCount(2)
  await expect(nodes(page)).toHaveCount(7)
  await page.getByRole('button', { name: 'Add to the design: orders-db' }).click()
  await expect(nodes(page)).toHaveCount(8)
  await expect(page.getByTestId('drift')).toContainText('The design matches new.aal.json')
  await page.getByTitle('Undo (⌘Z)').click()
  await expect(nodes(page)).toHaveCount(7)
  await expect(page.getByTestId('drift-item')).toHaveCount(2)
})

test('a design check is dismissed with a reason, which is saved', async ({ page }) => {
  await openSample(page)
  const checks = page.getByRole('region', { name: 'Design checks' })
  await checks.getByRole('button', { name: /Design checks/ }).click()
  const open = checks.getByTestId('design-check')
  const before = await open.count()
  expect(before).toBeGreaterThan(1)
  await checks.getByRole('button', { name: /^Dismiss: / }).first().click()
  await expect(checks.getByRole('button', { name: 'Dismiss', exact: true })).toBeDisabled()
  await checks.getByLabel('Reason for dismissing').fill('Only a demo')
  await page.keyboard.press('Enter')
  await expect(open).toHaveCount(before - 1)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.reload()
  await checks.getByRole('button', { name: /Design checks/ }).click()
  await checks.getByText('1 dismissed').click()
  await expect(checks).toContainText('Only a demo')
  await checks.getByRole('button', { name: /^Bring back: / }).click()
  await expect(open).toHaveCount(before)
})

test('challenges have no design checks', async ({ page }) => {
  await openSample(page)
  await expect(page.getByRole('region', { name: 'Design checks' })).toBeVisible()
  await page.goto('/')
  await createProject(page, 'Practice')
  await page.getByRole('button', { name: 'Challenges' }).click()
  await page.getByTestId('challenge-order-management').click()
  await expect(page.getByTestId('challenge-goals')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Design checks' })).toHaveCount(0)
})
