/** Regions and zones: drawing them, putting components in, losing them. */
import { expect, test, type Page } from '@playwright/test'
import { createProject, dragPaletteItemToCanvas, nodes, openSample } from './helpers'

const place = (page: Page, name: string) => page.getByTestId('place').filter({ hasText: name })
const label = (page: Page, name: string) => place(page, name).locator('.place-handle')
const node = (page: Page, name: string) => page.locator('.react-flow__node-component').filter({ hasText: name })
const item = (page: Page, name: string) => page.getByTitle(`Drag to add a ${name}`, { exact: true })

async function dragBy(page: Page, target: ReturnType<typeof node>, dx: number, dy: number) {
  const box = (await target.boundingBox())!
  const [x, y] = [box.x + Math.min(40, box.width / 2), box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 })
  await page.mouse.move(x + dx, y + dy, { steps: 4 })
  await page.mouse.up()
}

/** Region 1 with Zone 1 and Zone 2 next to each other, and a service in Zone 1. */
async function build(page: Page) {
  await createProject(page)
  await page.getByRole('button', { name: 'New Architecture' }).first().click()
  await page.getByPlaceholder('Architecture name').fill('Zones')
  await page.keyboard.press('Enter')
  await page.locator('.react-flow__pane').waitFor()
  await dragPaletteItemToCanvas(page, item(page, 'Region'), { x: 60, y: 90 })
  await dragPaletteItemToCanvas(page, item(page, 'Zone'), { x: 80, y: 150 })
  await dragPaletteItemToCanvas(page, item(page, 'Zone'), { x: 380, y: 150 })
  await dragPaletteItemToCanvas(page, item(page, 'Service'), { x: 100, y: 230 })
}

test('boxes hold components: dropping, dragging out, moving the region, undo, and saving', async ({ page }) => {
  await build(page)
  await expect(page.getByTestId('place')).toHaveCount(3)
  await node(page, 'Service').click()
  const runsIn = page.getByTestId('runs-in')
  await expect(runsIn.getByLabel('Zone 1')).toBeChecked()
  await expect(runsIn).toContainText('Copies: 1 in Zone 1.')

  await dragBy(page, node(page, 'Service'), 300, 0)
  await expect(runsIn.getByLabel('Zone 2')).toBeChecked()
  await expect(runsIn.getByLabel('Zone 1')).not.toBeChecked()

  const corners = async () => Promise.all([place(page, 'Region 1'), place(page, 'Zone 2'), node(page, 'Service')].map(async (n) => (await n.boundingBox())!))
  const before = await corners()
  await dragBy(page, label(page, 'Region 1'), 40, 60)
  const moved = (await corners()).map((b, i) => [Math.round(b.x - before[i]!.x), Math.round(b.y - before[i]!.y)])
  expect(moved[0]![1]).toBeGreaterThan(30)
  expect(moved[1]).toEqual(moved[0])
  expect(moved[2]).toEqual(moved[0])

  // One undo for the region, one for the move into the other zone.
  await page.getByTitle(/^Undo/).click()
  await page.getByTitle(/^Undo/).click()
  await node(page, 'Service').click()
  await expect(runsIn.getByLabel('Zone 1')).toBeChecked()

  await runsIn.getByLabel('Zone 2').check()
  await expect(runsIn).toContainText('Enter at least 2 replicas')
  await page.getByLabel('Replicas', { exact: true }).fill('2')
  await page.keyboard.press('Enter')
  await expect(runsIn).toContainText('Copies: 1 in Zone 1, 1 in Zone 2.')
  await expect(node(page, 'Service')).toContainText('2 zones')

  await label(page, 'Zone 2').click()
  await page.getByTestId('place-form').getByLabel('Name').fill('Zone B')
  await page.keyboard.press('Enter')
  await expect(place(page, 'Zone B')).toBeVisible()
  await expect(page.getByTestId('place-form')).toContainText('Runs here: Service.')

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('place')).toHaveCount(3)
  await expect(node(page, 'Service')).toContainText('2 zones')

  // The zone goes; what is in it stays.
  await label(page, 'Zone B').click()
  await page.keyboard.press('Delete')
  await expect(page.getByTestId('place')).toHaveCount(2)
  await expect(node(page, 'Service')).toHaveCount(1)
})

test('losing a zone moves the load to the other copies, and losing the region stops the service', async ({ page }) => {
  await build(page)
  await node(page, 'Service').click()
  await page.getByTestId('runs-in').getByLabel('Zone 2').check()
  for (const [field, value] of [['Replicas', '2'], ['Capacity (req/s)', '1000'], ['Processing latency (ms)', '10']] as const) {
    await page.getByLabel(field, { exact: true }).fill(value)
    await page.keyboard.press('Enter')
  }
  await page.getByRole('button', { name: 'Simulate' }).click()
  await page.getByLabel(/Arrival rate/).fill('400')
  await expect(node(page, 'Service')).toContainText('40%')

  await page.getByLabel('What fails').selectOption({ label: 'Lose a zone' })
  await page.getByLabel('Where').selectOption({ label: 'Zone 2' })
  await page.getByRole('button', { name: 'Add failure' }).click()
  await expect(page.getByText('Zone 2 lost', { exact: true })).toBeVisible()
  await expect(node(page, 'Service')).toContainText('80%')
  await expect(place(page, 'Zone 2')).toHaveAttribute('data-lost', 'true')
  await expect(place(page, 'Zone 1')).not.toHaveAttribute('data-lost', 'true')

  await page.getByLabel('What fails').selectOption({ label: 'Lose a region' })
  await page.getByRole('button', { name: 'Add failure' }).click()
  await expect(node(page, 'Service')).toContainText('DOWN')
  await expect(page.locator('[data-lost=true]')).toHaveCount(3)
})

test('auto-layout keeps components in their boxes, and designs without zones look as before', async ({ page }) => {
  await openSample(page)
  await expect(page.getByTestId('place')).toHaveCount(0)
  await node(page, 'Orders DB').click()
  await expect(page.getByTestId('runs-in')).toHaveCount(0)
  await dragPaletteItemToCanvas(page, item(page, 'Region'), { x: 20, y: 420 })
  await node(page, 'Orders DB').click()
  await page.getByTestId('runs-in').getByLabel('Region 1').check()
  await expect(node(page, 'Orders DB')).toContainText('Region 1')
  await page.getByRole('button', { name: 'Auto-layout' }).click()
  // Drawn in its region now, so the box says it.
  await expect(node(page, 'Orders DB')).not.toContainText('Region 1')
  await expect(nodes(page)).toHaveCount(10)
})
