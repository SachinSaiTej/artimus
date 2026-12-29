import { expect, test } from '@playwright/test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { serializeAalDocument } from '@artimus/aal-spec'
import { ingestDirectory } from '@artimus/ingest'
import { createProject, nodes, openSample } from './helpers'

test('an ingested, re-merged architecture shows provenance and stale components', async ({ page }) => {
  // Ingest v1, then re-ingest v2 (cache removed) into it — exactly what the CLI does.
  const dir = mkdtempSync(path.join(tmpdir(), 'artimus-e2e-ingest-'))
  const compose = path.join(dir, 'compose.yaml')
  writeFileSync(compose, 'services:\n  api:\n    build: ./api\n    ports: ["80:80"]\n    depends_on: [db, cache]\n  db:\n    image: postgres:16\n  cache:\n    image: redis:7\n')
  const first = await ingestDirectory(dir, { systemName: 'Ingested shop' })
  writeFileSync(compose, 'services:\n  api:\n    build: ./api\n    ports: ["80:80"]\n    depends_on: [db]\n  db:\n    image: postgres:16\n')
  const merged = await ingestDirectory(dir, { previous: first.doc })
  const file = path.join(dir, 'shop.aal.json')
  writeFileSync(file, serializeAalDocument(merged.doc))

  await createProject(page)
  await page.locator('input[type="file"]').setInputFiles(file)
  await expect(nodes(page)).toHaveCount(4) // users, api, db, cache (kept, stale)

  const cache = nodes(page).filter({ hasText: 'cache' })
  await expect(cache.getByText('STALE')).toBeVisible()
  await expect(page.getByText(/was not found in the source on the last ingest/).first()).toBeVisible()

  await cache.click()
  const card = page.getByTestId('provenance')
  await expect(card.getByText('Not found in the source on the last ingest')).toBeVisible()
  await expect(card.getByText('compose.yaml:8')).toBeVisible()
  await expect(card.getByText('compose · 90%')).toBeVisible()
  await expect(card.getByText(/image "redis:7" matched rule redis/)).toBeVisible()
})

test('selecting an API highlights its path across services and Esc or empty canvas resets it', async ({ page }) => {
  const shop = path.resolve(import.meta.dirname, '../../../packages/ingest/fixtures/code/shop')
  const { doc } = await ingestDirectory(shop, { systemName: 'Shop' })
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'artimus-e2e-apis-')), 'shop.aal.json')
  writeFileSync(file, serializeAalDocument(doc))

  await createProject(page)
  await page.locator('input[type="file"]').setInputFiles(file)
  await expect(nodes(page)).toHaveCount(8)
  const on = page.locator('[data-path="on"]')
  const off = page.locator('[data-path="off"]')

  await page.getByRole('button', { name: 'APIs 5' }).click()
  const panel = page.getByRole('complementary', { name: 'APIs' })

  // One service and its database, reached by users.
  await panel.getByRole('button', { name: /GET.*\/api\/orders\/\{order_id\}/ }).click()
  await expect(on).toHaveCount(3)
  await expect(off).toHaveCount(5)
  await expect(page.locator('.react-flow__edge.on-path')).toHaveCount(2)
  await expect(off.first()).toHaveCSS('opacity', '0.18')
  await expect
    .poll(async () => (await on.first().boundingBox())!.height / (await off.first().boundingBox())!.height)
    .toBeGreaterThan(1.05)

  // Drag the diagram mostly out of view; the next selection must bring its path back.
  const pane = (await page.locator('.react-flow__pane').boundingBox())!
  await page.mouse.move(pane.x + 40, pane.y + 40)
  await page.mouse.down()
  await page.mouse.move(pane.x + pane.width - 40, pane.y + 40, { steps: 5 })
  await page.mouse.up()

  // Through every service, the queue, and out to the mail server.
  await panel.getByRole('button', { name: /POST.*\/api\/orders/ }).click()
  await expect(on).toHaveCount(8)
  // The whole path is brought into view, not hidden behind the side panels.
  const canvas = (await page.locator('.react-flow').boundingBox())!
  const inside = async (name: string) => {
    const box = (await nodes(page).filter({ hasText: name }).boundingBox())!
    return box.x >= canvas.x && box.x + box.width <= canvas.x + canvas.width
  }
  for (const name of ['Users', 'Mail server']) await expect.poll(() => inside(name)).toBe(true)
  const steps = page.getByTestId('api-steps')
  await expect(steps.getByRole('listitem')).toHaveCount(7)
  await expect(steps.getByText('clients.py:9')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.locator('[data-path]')).toHaveCount(0)

  await panel.getByRole('button', { name: /health/ }).click()
  await expect(on).toHaveCount(2)
  await expect(page.getByText('Handled inside orders; it calls nothing else.')).toBeVisible()
  await page.locator('.react-flow__pane').click({ position: { x: 8, y: 8 } })
  await expect(page.locator('[data-path]')).toHaveCount(0)

  // Looking at paths is not an edit.
  await expect(page.getByText('Unsaved changes')).toHaveCount(0)

  await panel.getByLabel('Search APIs').fill('mail')
  await expect(panel.getByRole('button', { name: /POST.*\/api\/orders/ })).toBeVisible()
  await expect(panel.getByRole('button', { name: /health/ })).toHaveCount(0)
})

test('a system no API uses is labelled on the canvas and explained in the Inspector', async ({ page }) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'artimus-e2e-unused-'))
  writeFileSync(path.join(dir, 'requirements.txt'), 'fastapi\nrequests\n')
  writeFileSync(path.join(dir, 'main.py'), 'from fastapi import FastAPI\napp = FastAPI()\n@app.get("/health")\ndef health():\n    return "ok"\n')
  writeFileSync(path.join(dir, 'old.py'), 'import requests\ndef search(q):\n    return requests.get("https://old-search.com/v1")\n')
  const { doc } = await ingestDirectory(dir, { systemName: 'Search' })
  const file = path.join(dir, 'search.aal.json')
  writeFileSync(file, serializeAalDocument(doc))

  await createProject(page)
  await page.locator('input[type="file"]').setInputFiles(file)
  await expect(nodes(page)).toHaveCount(3)
  await expect(page.getByText('UNUSED?')).toHaveCount(1)
  await expect(nodes(page).filter({ hasText: 'old-search.com' }).getByText('UNUSED?')).toBeVisible()
  await page.getByTestId(/^rf__edge-.*old-search-com/).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('provenance').getByText('no API or job was found that uses it')).toBeVisible()
})

test('scheduled jobs show their timing on the canvas, in the panel, and in the Inspector', async ({ page }) => {
  const { doc } = await ingestDirectory(path.resolve(import.meta.dirname, '../../../packages/ingest/fixtures/code/jobs'), { systemName: 'Reports' })
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'artimus-e2e-jobs-')), 'reports.aal.json')
  writeFileSync(file, serializeAalDocument(doc))

  await createProject(page)
  await page.locator('input[type="file"]').setInputFiles(file)
  const timers = nodes(page).filter({ hasText: 'reports timers' })
  await expect(timers.getByText('4 jobs')).toBeVisible()
  await timers.click()
  await expect(page.getByTestId('schedules')).toContainText('refresh_ratesevery 5 minutes')
  await expect(page.getByTestId('schedules')).toContainText('send_digestMonday to Friday at 08:00')

  await expect(page.getByRole('button', { name: 'APIs 3' })).toBeVisible() // two APIs and the queued task
  await page.getByRole('button', { name: 'Jobs 4' }).click()
  const jobs = page.getByRole('complementary', { name: 'Jobs' })
  await expect(jobs.getByRole('button', { name: /refresh_rates/ })).toContainText('Calls api.exchange-rates.io · Writes to rates')
  await jobs.getByRole('button', { name: /delete_old_reports/ }).click()
  await expect(jobs.getByText('Remove reports older than 90 days.')).toBeVisible()
  await expect(jobs.getByTestId('step-query')).toHaveText("delete from reports where created_at < now() - interval '90 days'")
  await expect(jobs.getByText('· delete_old_reports')).toBeVisible()

  await jobs.getByRole('button', { name: /JOB.*send_digest.*Monday to Friday/ }).click()
  await expect(page.locator('[data-path="on"]')).toHaveCount(4) // timers, queue, worker, mail vendor
  await expect(page.getByTestId('api-steps').getByRole('listitem')).toHaveCount(3)
})

test('several files go into the open project, or none when one is broken', async ({ page }) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'artimus-e2e-repos-'))
  const { doc } = await ingestDirectory(path.resolve(import.meta.dirname, '../../../packages/ingest/fixtures/code/jobs'), { systemName: 'order-service' })
  const files = ['order-service', 'stock-service'].map((name) => {
    const file = path.join(dir, `${name}.aal.json`)
    writeFileSync(file, serializeAalDocument({ ...doc, system: { ...doc.system, name } }))
    return file
  })
  const broken = path.join(dir, 'broken.aal.json')
  writeFileSync(broken, '{}')

  await createProject(page)
  await page.locator('input[type="file"]').setInputFiles([...files, broken])
  await expect(page.getByText(/Import failed, nothing was added\. broken\.aal\.json/)).toBeVisible()
  await expect(page.getByText('stock-service')).toHaveCount(0)

  await page.locator('input[type="file"]').setInputFiles(files)
  await expect(page.getByText('order-service', { exact: true })).toHaveCount(1)
  await expect(page.getByText('stock-service', { exact: true })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Open', exact: true })).toHaveCount(2)
  await expect(page.getByRole('heading', { name: 'E2E Project' })).toBeVisible() // still the same project
})

test('a hand-drawn design has no code lists', async ({ page }) => {
  await openSample(page)
  await expect(page.getByRole('button', { name: 'Snapshots' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^(APIs|Jobs)/ })).toHaveCount(0)
})
