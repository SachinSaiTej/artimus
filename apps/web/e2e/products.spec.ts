/** Products, clouds, and standby copies in another region. */
import { expect, test, type Page } from '@playwright/test'
import { createProject, dragPaletteItemToCanvas } from './helpers'

const node = (page: Page, name: string) => page.locator('.react-flow__node-component').filter({ hasText: name })

async function newDesign(page: Page) {
  await createProject(page)
  await page.getByRole('button', { name: 'New Architecture' }).first().click()
  await page.getByPlaceholder('Architecture name').fill('Products')
  await page.keyboard.press('Enter')
  await page.locator('.react-flow__pane').waitFor()
}

test('choosing a product while placing it, changing it, and choosing a cloud', async ({ page }) => {
  await newDesign(page)
  await page.getByLabel('Products for Message Queue').click()
  await expect(page.getByText('Many consumers read the same events')).toBeVisible()
  await dragPaletteItemToCanvas(page, page.getByTitle('Drag to add Kafka as a Message Queue'), { x: 300, y: 200 })
  const queue = node(page, 'Message Queue')
  await expect(queue).toContainText('Kafka')

  await page.getByLabel('Cloud').selectOption('aws')
  await expect(queue).toContainText('Kafka · Amazon MSK')
  const logo = queue.locator('img')
  await expect(logo).toHaveAttribute('src', '/clouds/aws/msk.svg')
  expect(await logo.evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth))).toBeGreaterThan(0)

  await queue.click()
  const product = page.getByTestId('product')
  await expect(product).toContainText('Runs as Amazon MSK')
  await product.getByRole('button', { name: 'Change' }).click()
  await product.getByRole('radio', { name: 'RabbitMQ' }).check()
  await expect(queue).toContainText('Amazon MQ for RabbitMQ')
  await product.getByRole('radio', { name: 'Not decided' }).check()
  await expect(queue).toContainText('Amazon SQS')
  await page.keyboard.press('Escape')

  // Searching finds products too.
  await page.getByLabel('Search components').fill('postgre')
  await expect(page.getByTitle('Drag to add PostgreSQL as a Relational Database')).toBeVisible()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(queue).toContainText('Amazon SQS')
})

test('a standby copy takes over when the region is lost', async ({ page }) => {
  await newDesign(page)
  await dragPaletteItemToCanvas(page, page.getByTitle('Drag to add a Client', { exact: true }), { x: 20, y: 30 })
  await dragPaletteItemToCanvas(page, page.getByTitle('Drag to add a Region', { exact: true }), { x: 10, y: 130 })
  await dragPaletteItemToCanvas(page, page.getByTitle('Drag to add a Region', { exact: true }), { x: 10, y: 560 })
  await dragPaletteItemToCanvas(page, page.getByTitle('Drag to add a Relational Database', { exact: true }), { x: 60, y: 250 })
  await node(page, 'Relational Database').click()
  await expect(page.getByLabel('Name')).toHaveValue('Relational Database')
  await page.getByLabel('Standby copy in another region').check()
  await page.getByLabel('Switching takes (s)').fill('90')
  await page.getByLabel('Its data is behind by (s)').fill('10')
  await page.getByLabel('Its data is behind by (s)').press('Tab')

  await page.getByRole('button', { name: 'Simulate', exact: true }).click()
  await page.getByLabel('What fails').selectOption('region_outage')
  await page.getByLabel('Where').selectOption({ label: 'Region 1' })
  await page.getByRole('button', { name: /^Add( failure)?$/ }).click()
  const card = page.getByTestId('recovery')
  await expect(card).toContainText('Works again in Region 2 after 90 s. What was written in the last 10 s is lost.')
  await expect(node(page, 'Relational Database')).toContainText('now in Region 2')
  await expect(node(page, 'Relational Database')).not.toContainText('DOWN')
})
