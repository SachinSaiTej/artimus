import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { createProject, nodes, openSample } from './helpers'

const ORDER_SERVICE = path.resolve(import.meta.dirname, '../../../examples/from-code/retail-shop/order-service.aal.json')
const code = (page: Page) => page.getByRole('region', { name: 'Code' })
const units = (page: Page) => page.locator('[data-code-node="unit"]')
const here = (page: Page) => code(page).locator('[aria-current="page"]')

async function openShop(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open the sample project' }).click()
  await expect(page.locator('[data-kind="service"]')).toHaveCount(6)
}

test('from the project into a service, a class, and a method, and back out', async ({ page }) => {
  await openShop(page)
  await page.locator('[data-kind="service"]').filter({ hasText: 'order-service' }).dblclick()
  await expect(here(page)).toHaveText('order-service')
  await expect(units(page)).toHaveCount(7)

  await units(page).filter({ hasText: 'OrderService' }).dblclick()
  await expect(here(page)).toHaveText('OrderService')
  await code(page).getByRole('button', { name: 'place(request)', exact: true }).click()
  await expect(here(page)).toHaveText('place()')
  await expect(code(page).getByRole('complementary')).toContainText(/CatalogClient\.getProduct\(\).*OrderRepository\.save\(\).*OrderEvents\.placed\(\).*Called by.*OrderController\.place\(\)/s)
  await expect(page.locator('[data-code-node="unit"][data-path="off"]')).toHaveCount(2)

  await page.reload()
  await expect(here(page)).toHaveText('place()')

  await page.keyboard.press('Escape')
  await expect(here(page)).toHaveText('OrderService')
  await page.keyboard.press('Escape')
  await expect(here(page)).toHaveText('order-service')
  await page.keyboard.press('Escape')
  await expect(code(page)).toHaveCount(0)
  await expect(page.locator('[data-kind="service"]')).toHaveCount(6)

  await page.goBack()
  await expect(here(page)).toHaveText('order-service')
})

test('the camera flies into the box that is opened, and back; not with reduced motion', async ({ page }) => {
  const flights = () => page.evaluate(() => (window as unknown as { flights: string[] }).flights.splice(0))
  await page.addInitScript(() => {
    const flights: string[] = ((window as unknown as { flights: string[] }).flights = [])
    const animate = Element.prototype.animate
    Element.prototype.animate = function (frames, options) {
      const last = Array.isArray(frames) ? frames[frames.length - 1]?.transform : undefined
      if (last && typeof options === 'object' && options.pseudoElement?.includes('old(stage)')) flights.push(String(last))
      return animate.call(this, frames, options)
    }
  })
  const zoom = (flight: string | undefined) => Number(/scale\(([\d.]+)\)/.exec(flight ?? '')?.[1])
  await openShop(page)
  await page.locator('[data-kind="service"]').filter({ hasText: 'order-service' }).dblclick()
  await expect(here(page)).toHaveText('order-service')
  await expect.poll(async () => zoom((await flights())[0])).toBeGreaterThan(2)
  await page.keyboard.press('Escape')
  await expect(code(page)).toHaveCount(0)
  await expect.poll(async () => zoom((await flights())[0])).toBeLessThan(0.5)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('[data-kind="service"]').filter({ hasText: 'order-service' }).dblclick()
  await expect(here(page)).toHaveText('order-service')
  expect(await flights()).toEqual([])
})

test('data classes and getters are hidden until asked for, and another service opens from here', async ({ page }) => {
  await openShop(page)
  await page.locator('[data-kind="service"]').filter({ hasText: 'order-service' }).dblclick()
  await expect(units(page)).toHaveCount(7)
  await code(page).getByRole('checkbox', { name: /Show data classes/ }).check()
  await expect.poll(() => units(page).count()).toBeGreaterThan(7)

  await code(page).getByRole('button', { name: 'Zoom into catalog-service' }).click()
  await expect(here(page)).toHaveText('catalog-service')
  await expect(units(page).filter({ hasText: 'main.py' })).toBeVisible() // plain functions: the file is the box
})

test('the calls behind an API in order, across services', async ({ page }) => {
  await openShop(page)
  await page.getByRole('complementary', { name: 'Details' }).getByRole('button', { name: /POST\s*\/api\/orders/ }).click()
  await page.getByRole('button', { name: 'Show calls in order' }).click()
  const calls = page.getByTestId('sequence-message')
  await expect(calls.nth(0)).toHaveAccessibleName('Caller to OrderController: POST /api/orders')
  await expect(calls.nth(1)).toHaveAccessibleName('OrderController to OrderService: place()')
  await expect(calls.nth(3)).toHaveAccessibleName('CatalogClient to main.py: GET /api/products/{sku}')
  await expect(page.getByText(/calls in 6 services/)).toBeVisible()

  await calls.nth(1).click()
  await expect(page.getByTestId('message-details')).toContainText('OrderController.java')
  await page.getByTestId('message-details').getByRole('button', { name: 'Zoom into OrderService' }).click()
  await expect(here(page)).toHaveText('OrderService')
})

test('a line opens in VS Code once the folder is known', async ({ page }) => {
  await openShop(page)
  await page.locator('[data-kind="service"]').filter({ hasText: 'order-service' }).dblclick()
  await units(page).filter({ hasText: 'OrderService' }).dblclick()
  await code(page).getByRole('button', { name: 'Set the folder' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('/work/order-service')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  const link = code(page).getByRole('link', { name: /OrderService\.java:10/ })
  await expect(link).toHaveAttribute('href', 'vscode://file/work/order-service/src/main/java/com/retail/orders/OrderService.java:10')
})

test('the diagram underneath keeps its place, selection, and history', async ({ page }) => {
  await createProject(page)
  await page.locator('input[type="file"]').setInputFiles(ORDER_SERVICE)
  const service = nodes(page).filter({ has: page.getByRole('button', { name: 'Zoom into order-service', exact: true }) })
  await service.click()
  await page.keyboard.press('ControlOrMeta+d')
  const count = await nodes(page).count()
  const undo = page.getByRole('button', { name: /^Undo/ })
  await expect(undo).toBeEnabled()
  const before = await service.first().boundingBox()

  await service.first().dblclick()
  await expect(here(page)).toHaveText('order-service')
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('Delete')
  await page.keyboard.press('Escape')
  await expect(code(page)).toHaveCount(0)
  await expect(nodes(page)).toHaveCount(count)
  await expect(undo).toBeEnabled()
  expect(await service.first().boundingBox()).toEqual(before)
})

test('no zoom in a hand-drawn design or a shared link', async ({ page }) => {
  await openSample(page)
  await expect(page.getByRole('button', { name: /^Zoom into/ })).toHaveCount(0)
  await nodes(page).first().dblclick()
  await expect(code(page)).toHaveCount(0)

  await page.goto('/')
  await page.locator('input[type="file"]').setInputFiles(ORDER_SERVICE)
  await expect(page.getByRole('button', { name: 'Zoom into order-service', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Share' }).click()
  await page.goto(await page.getByLabel('Link', { exact: true }).inputValue())
  await expect(nodes(page).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /^Zoom into/ })).toHaveCount(0)
})
