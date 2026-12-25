import { expect, test } from '@playwright/test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { serializeAalDocument } from '@artimus/aal-spec'
import { ingestDirectory } from '@artimus/ingest'
import { createProject, nodes } from './helpers'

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
