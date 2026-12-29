import { expect, test } from '@playwright/test'
import { createProject, dragPaletteItemToCanvas, nodes } from './helpers'

test('a challenge starts empty, explains what is missing, and is passed by its sample solution', async ({ page }) => {
  await createProject(page)
  await page.getByRole('button', { name: 'Challenges' }).click()
  await page.getByTestId('challenge-order-management').click()

  await expect(nodes(page)).toHaveCount(1)
  await expect(page.getByTestId('challenge-goals')).toContainText('Handles 800 requests/s')

  // Fixed values are shown, not editable.
  await dragPaletteItemToCanvas(page, page.getByTitle('Drag to add a Service', { exact: true }), { x: 420, y: 300 })
  await expect(nodes(page)).toHaveCount(2)
  await nodes(page).filter({ hasText: 'Service' }).click()
  await expect(page.getByTestId('fixed-values')).toContainText('20 ms')
  await expect(page.getByLabel('Processing latency (ms)')).toHaveCount(0)

  await page.getByRole('button', { name: 'Check my design' }).click()
  await expect(page.getByTestId('challenge-grade')).toContainText('Not yet: 1 to fix', { timeout: 20_000 })
  await expect(page.getByTestId('check-client')).toContainText('not connected')

  await page.getByRole('button', { name: 'Open a sample solution' }).click()
  await expect(nodes(page)).toHaveCount(11)
  await page.getByRole('button', { name: 'Check my design' }).click()
  await expect(page.getByTestId('challenge-grade')).toContainText('Passed', { timeout: 20_000 })

  // An edit makes the shown grade outdated, and the unfinished design was saved.
  await nodes(page).filter({ hasText: 'Orders DB' }).click()
  await page.getByLabel('Replicas').fill('1')
  await page.getByLabel('Replicas').press('Enter')
  await expect(page.getByTestId('challenge-grade')).toContainText('The design changed')
  await page.goBack()
  await expect(nodes(page)).toHaveCount(2)
})
