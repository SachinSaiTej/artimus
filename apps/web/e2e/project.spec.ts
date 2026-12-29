import { expect, test, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createProject, nodes } from './helpers'

const SHOP = path.resolve(import.meta.dirname, '../../../examples/from-code/retail-shop')
const file = (service: string) => path.join(SHOP, `${service}-service.aal.json`)
const boxes = (page: Page, kind: string) => page.locator(`[data-kind="${kind}"]`)

async function openShop(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open the sample project' }).click()
  await expect(boxes(page, 'service')).toHaveCount(6)
}

test('the project view shows topics, and one API across all services', async ({ page }) => {
  await openShop(page)
  await expect(boxes(page, 'topic')).toHaveCount(9)
  await expect(boxes(page, 'outside')).toHaveCount(3)

  await page.getByRole('complementary', { name: 'Details' }).getByRole('button', { name: /POST\s*\/api\/orders/ }).click()
  const steps = page.getByTestId('path-stage')
  await expect(steps.first()).toContainText('order-service')
  await expect(steps.filter({ hasText: 'receives inventory.reserved from inventory-service' })).toContainText('payment-service')
  await expect(page.locator('[data-kind="service"][data-path="on"]')).toHaveCount(6)

  // A path that stays inside one service dims the others; Esc brings them back.
  await page.getByRole('button', { name: 'All APIs and jobs' }).click()
  await page.getByLabel('Search APIs and jobs').fill('payments/')
  await page.getByRole('button', { name: /\/api\/payments\/\{orderId\}/ }).click()
  await expect(page.getByText('Stays inside payment-service.')).toBeVisible()
  await expect(page.locator('[data-kind][data-path="on"]')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-path="off"]')).toHaveCount(0)

  await boxes(page, 'topic').filter({ hasText: 'order.placed' }).click()
  const topic = page.getByTestId('topic-details')
  await expect(topic).toContainText('Topic on Kafka')
  await expect(topic).toContainText(/Published by\s*order-service.*Consumed by\s*inventory-service.*notification-service/s)
})

test('only the selected services, with or without who else they talk to, and moves are remembered', async ({ page }) => {
  await openShop(page)
  await page.getByRole('button', { name: 'None' }).click()
  await expect(page.getByText('Tick a service on the left to show it.')).toBeVisible()
  await page.getByLabel('Show inventory-service').check()
  await page.getByLabel('Show payment-service').check()
  await expect(boxes(page, 'service')).toHaveCount(2)
  await expect(boxes(page, 'topic')).toHaveText(['inventory.reserved'])

  await page.getByLabel('Show who else they talk to').check()
  await expect(boxes(page, 'neighbour')).toHaveText(['catalog-service', 'notification-service', 'order-service'])

  await page.getByLabel('Show what is inside payment-service').click()
  await expect(boxes(page, 'service').filter({ hasText: 'payment-db' })).toBeVisible()

  const arrange = page.getByRole('button', { name: 'Arrange' })
  await expect(arrange).toBeDisabled()
  const box = boxes(page, 'service').filter({ hasText: 'inventory-service' })
  await box.hover({ position: { x: 30, y: 8 } })
  await page.mouse.down()
  await page.mouse.move(500, 640, { steps: 6 })
  await page.mouse.up()
  await expect(arrange).toBeEnabled()

  await page.reload()
  await expect(boxes(page, 'service')).toHaveCount(2)
  await expect(boxes(page, 'neighbour')).toHaveCount(3)
  await expect(page.getByText('payment-db').first()).toBeVisible()
  await expect(arrange).toBeEnabled()
  await arrange.click()
  await expect(arrange).toBeDisabled()
})

test('something that matches no service can be linked, and unlinked', async ({ page }) => {
  await openShop(page)
  const list = page.getByRole('region', { name: 'Not connected' })
  await list.getByLabel('Link carrier to a service').selectOption({ label: 'inventory-service' })
  await expect(list).toContainText('carrier → inventory-service')
  await expect(boxes(page, 'outside')).toHaveCount(2)
  await page.reload()
  await expect(boxes(page, 'outside')).toHaveCount(2)
  await list.getByRole('button', { name: 'Undo the link for carrier' }).click()
  await expect(boxes(page, 'outside')).toHaveCount(3)
})

test('a service names its neighbours without storing them, and opens them', async ({ page }) => {
  await openShop(page)
  await page.getByRole('complementary', { name: 'Services' }).getByRole('button', { name: 'order-service' }).click()
  await page.getByRole('button', { name: 'Open this service' }).click()

  const neighbours = page.getByTestId('neighbour')
  await expect(neighbours).toHaveCount(4)
  await expect(neighbours.filter({ hasText: 'payment-service' })).toContainText('publishes payment.completed')
  await expect(page.getByText('Up to date')).toBeVisible()
  // Not part of the design: the count in the inspector and the exported file stay the same.
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export' }).click()
  await page.getByRole('menuitem', { name: /JSON/ }).click()
  const exported = JSON.parse(readFileSync(await (await download).path(), 'utf8')) as { components: unknown[] }
  expect(exported.components).toHaveLength((JSON.parse(readFileSync(file('order'), 'utf8')) as { components: unknown[] }).components.length)

  await page.getByRole('button', { name: 'Neighbours' }).click()
  await expect(neighbours).toHaveCount(0)
  await page.getByRole('button', { name: 'Neighbours' }).click()

  // The service it calls is part of the design; it opens too.
  await page.getByRole('button', { name: 'Open catalog-service' }).click()
  await expect(neighbours.filter({ hasText: 'order-service' })).toContainText('calls GET /api/products/{sku}')
  await page.getByRole('button', { name: 'Open the whole project' }).click()
  await expect(boxes(page, 'service')).toHaveCount(6)
})

test('importing a service again asks, and updating keeps edits and takes a snapshot', async ({ page }, info) => {
  await createProject(page)
  const input = page.locator('input[type="file"]')
  await expect(page.getByRole('button', { name: 'Open project' })).toHaveCount(0)
  await input.setInputFiles([file('order'), file('catalog')])
  await expect(page.getByRole('button', { name: 'Open project' })).toBeVisible()

  // A newer version of the code, without the timers.
  const newer = JSON.parse(readFileSync(file('order'), 'utf8')) as { components: { id: string; name: string }[]; connections: { from: string; to: string }[] }
  const timers = newer.components.find((c) => c.name === 'order-service timers')!.id
  newer.components = newer.components.filter((c) => c.id !== timers)
  newer.connections = newer.connections.filter((c) => c.from !== timers && c.to !== timers)
  const changed = info.outputPath('order.aal.json')
  writeFileSync(changed, JSON.stringify(newer))

  await input.setInputFiles(changed)
  const dialog = page.getByRole('dialog', { name: 'Already in this project' })
  await expect(dialog).toContainText('order-service is already in this project')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: 'Open', exact: true })).toHaveCount(2)

  await input.setInputFiles(changed)
  await dialog.getByRole('button', { name: 'Update it' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open', exact: true })).toHaveCount(2)
  await page.getByRole('button', { name: 'Open', exact: true }).first().click()
  await expect(nodes(page).filter({ hasText: 'order-service timers' }).getByText('STALE')).toBeVisible()
  await page.getByRole('button', { name: 'Snapshots' }).click()
  await expect(page.getByText('Before re-import')).toBeVisible()

  await page.getByRole('button', { name: 'Projects' }).click()
  await input.setInputFiles(changed)
  await dialog.getByRole('button', { name: 'Keep both' }).click()
  await expect(nodes(page).first()).toBeVisible()
  await page.getByRole('button', { name: 'Projects' }).click()
  await expect(page.getByRole('button', { name: 'Open', exact: true })).toHaveCount(3)
})
