import { expect, test } from '@playwright/test'

test('all services are simulated together, and one can be taken down', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open the sample project' }).click()
  await expect(page.locator('[data-kind="service"]')).toHaveCount(6)
  await page.getByRole('button', { name: 'Simulate', exact: true }).click()
  const panel = page.getByTestId('project-simulation')
  await expect(panel.getByLabel('Entry 1', { exact: true })).toContainText('POST /api/orders')
  await expect(panel.getByRole('status')).toContainText('100 of 100/s')
  await expect(page.getByTestId('load-badge')).not.toHaveCount(0)
  await expect(panel).toContainText('default numbers')

  // Too much for the databases.
  await panel.getByLabel('Requests per second at entry 1').fill('5000')
  await expect(panel.getByRole('status')).toContainText('never')
  await expect(panel.getByTestId('service-load').filter({ hasText: 'order-service' })).toContainText('Overloaded')
  await panel.getByLabel('Requests per second at entry 1').fill('100')

  await panel.getByLabel('Share of payment.failed in percent').fill('5')
  await expect(panel).toContainText('5/s')

  await panel.getByLabel('Take inventory-service down').check()
  await expect(panel).toContainText('order.placed piles up by 100 messages/s until inventory-service is back.')
  await expect(page.locator('[data-kind="service"]').filter({ hasText: 'inventory-service' })).toContainText('DOWN')
  await panel.getByLabel('Take catalog-service down').check()
  await expect(panel.getByRole('status')).toContainText('Every request fails: catalog-service is down.')

  // A look at a service and back keeps the setup.
  await page.locator('[data-kind="service"]').filter({ hasText: 'payment-service' }).click()
  await page.getByRole('button', { name: 'Simulation', exact: true }).click()
  await expect(panel.getByLabel('Take catalog-service down')).toBeChecked()
  await page.getByRole('button', { name: 'Simulate', exact: true }).click()
  await expect(page.getByTestId('load-badge')).toHaveCount(0)
})
