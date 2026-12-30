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
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()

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

  await page.getByRole('button', { name: /^Export/ }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /AAL JSON/ }).click(),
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

test('an edit that would break the model is refused with an explanation (command layer)', async ({ page }) => {
  await openSample(page)

  // Save a scenario: it records the default entry component (the client) as its workload entry.
  await page.getByRole('button', { name: 'Simulate' }).click()
  await page.getByTitle('Save the current workload + faults as a scenario').click()
  const name = page.getByPlaceholder('Scenario name')
  await name.fill('Peak')
  await name.press('Enter')
  await page.getByRole('button', { name: 'Edit' }).click()

  // Deleting the scenario's entry component would dangle the scenario → refused.
  await nodes(page).filter({ hasText: 'Web / Mobile Client' }).click()
  await page.keyboard.press('Delete')

  const banner = page.getByRole('alert')
  await expect(banner).toContainText('Change not applied')
  await expect(banner).toContainText('Scenario "Peak"')
  await expect(nodes(page)).toHaveCount(SAMPLE_COMPONENT_COUNT)
  await expect(edges(page)).toHaveCount(SAMPLE_CONNECTION_COUNT)

  // A valid delete still works and clears the banner.
  await nodes(page).filter({ hasText: 'Fulfilment Worker' }).click()
  await page.keyboard.press('Delete')
  await expect(nodes(page)).toHaveCount(SAMPLE_COMPONENT_COUNT - 1)
  await expect(banner).toBeHidden()
})

test('inspector edits go through commands and undo one step at a time', async ({ page }) => {
  await openSample(page)
  await nodes(page).filter({ hasText: 'Orders DB' }).click()

  const name = page.getByLabel('Name', { exact: true })
  await name.fill('Orders Primary DB')
  await name.press('Enter')
  await expect(nodes(page).filter({ hasText: 'Orders Primary DB' })).toHaveCount(1)

  const capacity = page.getByLabel('Capacity (req/s)')
  await capacity.fill('1234')
  await capacity.press('Tab') // focus moves to the next field, which re-commits unchanged on blur

  // Clicking Undo blurs that field; the unchanged re-commit must not eat an undo step.
  // (Undo re-renders the canvas and clears the selection, so reselect to inspect.)
  await page.getByTitle('Undo (⌘Z)').click()
  await nodes(page).filter({ hasText: 'Orders Primary DB' }).click()
  await expect(page.getByLabel('Capacity (req/s)')).not.toHaveValue('1234')
  await page.getByTitle('Undo (⌘Z)').click()
  await expect(nodes(page).filter({ hasText: 'Orders DB' })).toHaveCount(1)
  await expect(nodes(page).filter({ hasText: 'Orders Primary DB' })).toHaveCount(0)
})

test('snapshot compare lists changes and tints the canvas', async ({ page }) => {
  await openSample(page)
  await page.getByTitle('Snapshots (version history)').click()
  await page.getByPlaceholder('Snapshot label (optional)').fill('Before tuning')
  await page.getByTitle('Save current state as a snapshot').click()
  await expect(page.getByText('Before tuning')).toBeVisible()

  // Change something after the snapshot: rename Orders Service (application → green accent, not amber).
  await nodes(page).filter({ hasText: 'Orders Service' }).click()
  const name = page.getByLabel('Name', { exact: true })
  await name.fill('Checkout Service')
  await name.press('Enter')

  await page.getByTitle('Compare this snapshot with the current architecture').click()
  const diff = page.getByTestId('diff-view')
  await expect(diff).toContainText('Changed (1)')
  await expect(diff).toContainText('name: "Orders Service" → "Checkout Service"')
  // Changed node is tinted amber while comparing; an unchanged one is not.
  const shadow = (label: string) => nodes(page).filter({ hasText: label }).locator('> div')
  await expect(shadow('Checkout Service')).toHaveCSS('box-shadow', /251, 191, 36/)
  await expect(shadow('API Gateway')).not.toHaveCSS('box-shadow', /251, 191, 36/)

  await page.getByTitle('Close comparison').click()
  await expect(diff).toBeHidden()
})

test('simulation explains a component: reasons, load sources, calculation, definitions', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Simulate' }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await nodes(page).filter({ hasText: 'Orders DB' }).click()

  const evidence = page.getByTestId('evidence')
  await expect(evidence).toContainText('Why')
  await expect(evidence).toContainText('Load comes from')
  await expect(evidence).toContainText('Orders Service')
  await expect(evidence).toContainText(/ρ = λ \/ μ = [\d,.]+ \/ [\d,.]+ = [\d.]+/)
  // Metric labels carry their definition.
  await expect(page.getByText('Utilization (ρ)')).toHaveAttribute('title', /Formula: ρ = λ \/ μ/)
  await expect(page.getByText('Model assumptions')).toBeVisible()
})

test('availability: SPOFs are flagged and adding replicas removes them', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Simulate' }).click()
  const card = page.getByTestId('availability')
  await expect(card).toContainText('System availability')
  await expect(card.getByRole('button', { name: 'Orders Service' })).toBeVisible()
  await expect(nodes(page).filter({ hasText: 'Orders Service' })).toContainText('SPOF')
  const before = Number((await card.getByText(/%$/).first().textContent())!.replace('%', ''))

  await page.getByRole('button', { name: 'Edit' }).click()
  await nodes(page).filter({ hasText: 'Orders Service' }).click()
  const replicas = page.getByLabel('Replicas')
  await replicas.fill('3')
  await replicas.press('Enter')
  await page.getByRole('button', { name: 'Simulate' }).click()

  await expect(card.getByRole('button', { name: 'Orders Service' })).toHaveCount(0)
  await expect(nodes(page).filter({ hasText: 'Orders Service' })).not.toContainText('SPOF')
  const after = Number((await card.getByText(/%$/).first().textContent())!.replace('%', ''))
  expect(after).toBeGreaterThan(before)
})

test('invalid replica count is refused by the command layer', async ({ page }) => {
  await openSample(page)
  await nodes(page).filter({ hasText: 'Orders Service' }).click()
  const replicas = page.getByLabel('Replicas')
  await replicas.fill('0')
  await replicas.press('Enter')
  await expect(page.getByRole('alert')).toContainText('replicas')
})

test('new from template opens a ready-to-simulate architecture', async ({ page }) => {
  await createProject(page)
  await page.getByRole('button', { name: 'Templates', exact: true }).click()
  const gallery = page.getByRole('dialog', { name: 'New from template' })
  await expect(gallery.getByRole('button')).toHaveCount(8) // six templates, the sample project, close
  await gallery.getByTestId('template-url-shortener').click()
  await expect(nodes(page)).toHaveCount(9)
  await expect(page.getByText('Redirect Service')).toBeVisible()
  await page.getByRole('button', { name: 'Simulate' }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByText('Throughput', { exact: true })).toBeVisible()
})

test('export the diagram as PNG and SVG, including the simulation overlay', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Simulate' }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByText('Throughput', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: /^Export/ }).click()
  const [png] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /PNG image/ }).click(),
  ])
  expect(png.suggestedFilename()).toBe('e-commerce-checkout.png')
  const pngBytes = await readFile(await png.path())
  expect(pngBytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a') // PNG signature
  expect(pngBytes.length).toBeGreaterThan(20_000)

  await page.getByRole('button', { name: /^Export/ }).click()
  const [svg] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /SVG image/ }).click(),
  ])
  expect(svg.suggestedFilename()).toBe('e-commerce-checkout.svg')
  const svgText = await readFile(await svg.path(), 'utf8')
  expect(svgText).toContain('<svg')
  // Every component is in the image, not just the ones in the visible viewport.
  for (const name of ['Web / Mobile Client', 'Orders DB', 'Fulfilment Worker']) expect(svgText).toContain(name)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('stochastic mode runs in a worker, is reproducible, and shows percentiles and charts', async ({ page }) => {
  await createProject(page)
  await page.getByRole('button', { name: 'Templates', exact: true }).click()
  await page.getByTestId('template-url-shortener').click()
  await page.getByRole('button', { name: 'Simulate' }).click()
  await page.getByRole('radio', { name: 'Stochastic' }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()

  const results = page.getByTestId('stochastic-results')
  await expect(results).toBeVisible({ timeout: 20_000 })
  await expect(results.getByText('Latency p50 / p95 / p99')).toBeVisible()
  await expect(page.getByTestId('chart-latency')).toBeVisible()
  await expect(page.getByTestId('chart-throughput')).toBeVisible()
  await expect(results.getByText('Healthy')).toBeVisible()
  const first = await results.getByText(/events$/).textContent()
  const firstLatency = await results.getByText(/ ms$/).first().textContent()

  // Same seed ⇒ identical run; a new seed changes it.
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled({ timeout: 20_000 })
  await expect(results.getByText(/events$/)).toHaveText(first!)
  await expect(results.getByText(/ ms$/).first()).toHaveText(firstLatency!)

  await page.getByLabel('Seed').fill('7')
  await expect(results.getByText('Inputs changed — run again to update.')).toBeVisible()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(results.getByText(/seed 7/)).toBeVisible({ timeout: 20_000 })
  await expect(results.getByText(/ ms$/).first()).not.toHaveText(firstLatency!)
})

test('a timed outage in stochastic mode shows errors during the window and recovery after', async ({ page }) => {
  await createProject(page)
  await page.getByRole('button', { name: 'Templates', exact: true }).click()
  await page.getByTestId('template-url-shortener').click()
  await page.getByRole('button', { name: 'Simulate' }).click()
  await page.getByRole('radio', { name: 'Stochastic' }).click()
  await page.getByLabel('Duration (s)').fill('20')

  const target = page.locator('select').filter({ has: page.locator('option', { hasText: 'Redirect Service' }) }).last()
  await target.selectOption({ label: 'Redirect Service' })
  await page.getByLabel('Starts at (seconds)').fill('8')
  await page.getByLabel('Lasts (seconds)').fill('4')
  await page.getByRole('button', { name: 'Add failure' }).click()
  await expect(page.getByText('Redirect Service down @8s for 4s')).toBeVisible()

  await page.getByRole('button', { name: 'Run', exact: true }).click()
  const results = page.getByTestId('stochastic-results')
  await expect(results.getByText('Errors', { exact: true })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId('chart-errors')).toBeVisible()
  // 4 s down out of an 18 s measured window ⇒ roughly 22% errors, not 100%.
  const errorText = await results.getByText(/%$/).first().textContent()
  const errorPct = Number(errorText!.replace('%', ''))
  expect(errorPct).toBeGreaterThan(15)
  expect(errorPct).toBeLessThan(30)
})

test('auto-layout arranges the diagram without overlaps and undoes in one step', async ({ page }) => {
  await openSample(page)
  const positions = () =>
    nodes(page).evaluateAll((els) => els.map((el) => (el as HTMLElement).style.transform).join('|'))
  const before = await positions()

  await page.getByRole('button', { name: 'Auto-layout' }).click()
  // The first use loads the 1.5 MB layout engine, which is slow on a busy machine.
  await expect.poll(positions, { timeout: 20_000 }).not.toBe(before)
  await expect(page.getByText('Unsaved changes')).toBeVisible()

  const boxes = await nodes(page).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect))
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!
      const b = boxes[j]!
      const overlap = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
      expect(overlap, `nodes ${i} and ${j} overlap`).toBe(false)
    }

  await page.getByTitle(/^Undo/).click()
  await expect.poll(positions).toBe(before)
})
