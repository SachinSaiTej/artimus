import { expect, test } from '@playwright/test'
import path from 'node:path'
import { createProject, nodes } from './helpers'

const FILE = path.resolve(import.meta.dirname, '../../../examples/retry-storm.aal.json')

test('shows a monthly cost, and a price entered by hand replaces the estimate', async ({ page }) => {
  await createProject(page)
  await page.locator('input[type="file"]').setInputFiles(FILE)
  await expect(nodes(page)).toHaveCount(3)

  await page.getByRole('button', { name: 'Simulate' }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByTestId('cost-total')).toHaveText('$288 / month')
  await page.getByText('Cost per component').click()
  await expect(page.getByTestId('cost')).toContainText('Fargate, 2 vCPU / 4 GB')

  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await nodes(page).filter({ hasText: 'Payments' }).click()
  await page.getByLabel(/^Price/).fill('500')
  await page.getByLabel(/^Price/).press('Enter')
  await page.getByRole('button', { name: 'Simulate' }).click()
  await expect(page.getByTestId('cost-total')).toHaveText('$644 / month')
  await expect(page.getByTestId('cost')).toContainText('Price you entered')
})
