import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import {
  SAMPLE_COMPONENT_COUNT,
  SAMPLE_CONNECTION_COUNT,
  createProject,
  dragPaletteItemToCanvas,
  edges,
  nodes,
  openSample,
} from './helpers'

const EXAMPLE_AAL = path.resolve(import.meta.dirname, '../../../examples/ecommerce-checkout.aal.json')

test('load sample opens the editor with the full architecture', async ({ page }) => {
  await openSample(page)
  await expect(edges(page)).toHaveCount(SAMPLE_CONNECTION_COUNT)
  await expect(page.getByText('Orders DB')).toBeVisible()
})

test('add a component from the palette, connect it, save, and it survives reload', async ({ page }) => {
  await openSample(page)

  // Drag-and-drop from the palette into an empty area of the canvas.
  await page.getByLabel('Search components').fill('Search Index')
  const pane = (await page.locator('.react-flow__pane').boundingBox())!
  await dragPaletteItemToCanvas(page, page.getByTitle('Drag to add a Search Index'), {
    x: pane.width - 160,
    y: pane.height - 120,
  })
  await expect(nodes(page)).toHaveCount(SAMPLE_COMPONENT_COUNT + 1)

  // Connect: Orders Service (source handle, right) → new Search Index (target handle, left).
  const from = nodes(page).filter({ hasText: 'Orders Service' }).locator('.react-flow__handle.source')
  const to = nodes(page).filter({ hasText: 'Search Index' }).locator('.react-flow__handle.target')
  const a = (await from.boundingBox())!
  const b = (await to.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 })
  await page.mouse.up()
  await expect(edges(page)).toHaveCount(SAMPLE_CONNECTION_COUNT + 1)

  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved')).toBeVisible()

  await page.reload()
  await expect(nodes(page)).toHaveCount(SAMPLE_COMPONENT_COUNT + 1)
  await expect(edges(page)).toHaveCount(SAMPLE_CONNECTION_COUNT + 1)
})

test('simulate mode runs the engine and shows metrics', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Simulate' }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByText('Throughput', { exact: true })).toBeVisible()
  await expect(page.getByText('End-to-end latency')).toBeVisible()
})

test('a component outage marks the component DOWN on the canvas', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Simulate' }).click()

  const failures = page.locator('div').filter({ has: page.getByRole('button', { name: /Add failure/ }) }).last()
  const [kindSelect, targetSelect] = [failures.locator('select').nth(0), failures.locator('select').nth(1)]
  await kindSelect.selectOption({ label: 'Component outage' })
  await targetSelect.selectOption({ label: 'Orders DB' })
  await page.getByRole('button', { name: /Add failure/ }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()

  await expect(nodes(page).filter({ hasText: 'Orders DB' }).getByText('DOWN')).toBeVisible()
})

test('import validates at the boundary: valid AAL opens, invalid JSON is rejected', async ({ page }) => {
  await createProject(page)
  const fileInput = page.locator('input[type="file"]')

  await fileInput.setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"aalVersion": "1.0"') })
  await expect(page.getByText(/Import failed/)).toBeVisible()

  await fileInput.setInputFiles(EXAMPLE_AAL)
  await expect(nodes(page)).toHaveCount(SAMPLE_COMPONENT_COUNT)
})

test('export downloads the current document (incl. unsaved edits) and it re-imports', async ({ page }) => {
  await openSample(page)

  // Unsaved edit: export must reflect what the user sees, not the last save.
  const pane = (await page.locator('.react-flow__pane').boundingBox())!
  await dragPaletteItemToCanvas(page, page.getByTitle('Drag to add a Search Index'), {
    x: pane.width - 160,
    y: pane.height - 120,
  })
  await expect(nodes(page)).toHaveCount(SAMPLE_COMPONENT_COUNT + 1)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^[a-z0-9-]+\.aal\.json$/)
  const exportedPath = await download.path()
  const exported = JSON.parse(await readFile(exportedPath, 'utf8'))
  expect(exported.aalVersion).toBe('1.0')
  expect(exported.components).toHaveLength(SAMPLE_COMPONENT_COUNT + 1)
  expect(exported.connections).toHaveLength(SAMPLE_CONNECTION_COUNT)

  // Round-trip: the exported file passes the import boundary and opens intact.
  await page.getByTitle('Back to all projects').click()
  await page.locator('input[type="file"]').setInputFiles(exportedPath)
  await expect(nodes(page)).toHaveCount(SAMPLE_COMPONENT_COUNT + 1)
  await expect(edges(page)).toHaveCount(SAMPLE_CONNECTION_COUNT)
})
