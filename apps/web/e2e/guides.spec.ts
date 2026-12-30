/** The Features page and its live examples, each played step by step as its card says. */
import { expect, test, type Page } from '@playwright/test'
import { dragPaletteItemToCanvas, nodes } from './helpers'

const guide = (page: Page) => page.getByTestId('guide')
const next = (page: Page) => guide(page).getByRole('button', { name: 'Next' }).click()
const at = (page: Page, title: string) => expect(guide(page).getByRole('heading')).toHaveText(title)

async function learn(page: Page, id: string) {
  await page.goto(`/#/learn/${id}`)
  await expect(guide(page)).toBeVisible()
}
async function finish(page: Page) {
  await at(page, 'You did it')
  await expect(page.getByTestId('guide-learned')).toBeVisible()
}

test('the hint shows once, and an example opens in a new tab and ticks itself off', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByTestId('features-hint')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Features' })).toBeVisible()
  await expect(page.getByTestId('features-hint')).toHaveCount(0)

  await page.getByRole('link', { name: 'Features' }).click()
  const opened = context.waitForEvent('page')
  await page.getByRole('link', { name: 'Live example: Load and bottlenecks' }).click()
  const tab = await opened
  await at(tab, 'Start the simulator')
  await tab.getByRole('button', { name: 'Simulate', exact: true }).click()
  await at(tab, 'How busy is each part?')
  await next(tab)
  await tab.getByLabel('Arrival rate (requests / sec)').fill('1500')
  await at(tab, 'That is your bottleneck')
  await next(tab)
  await tab.getByLabel('Arrival rate (requests / sec)').fill('900')
  await finish(tab)

  await expect(page.getByTestId('feature-load').getByLabel('Done')).toBeVisible()
  await expect(page.getByTestId('features-progress')).toContainText(/^1 of/)
  await page.getByRole('button', { name: 'Projects' }).click()
  await expect(page.getByText('No projects yet')).toBeVisible() // the practice copy stays out
})

test('steps can be skipped and gone back to, and a step that is already done waits', async ({ page }) => {
  await learn(page, 'load')
  await guide(page).getByRole('button', { name: 'Skip' }).click()
  await at(page, 'How busy is each part?')
  await guide(page).getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Simulate', exact: true }).click()
  await at(page, 'How busy is each part?')
  await guide(page).getByRole('button', { name: 'Back' }).click()
  await expect(guide(page)).toContainText('already done')
  await next(page)
  await at(page, 'How busy is each part?')
  await page.reload()
  await at(page, 'Start the simulator')
  await guide(page).getByRole('link', { name: 'End the guide' }).click()
  await expect(page.getByRole('heading', { name: 'What Artimus can do' })).toBeVisible()
})

test('guide: follow an API', async ({ page }) => {
  await learn(page, 'api-paths')
  await next(page)
  await page.getByRole('button', { name: /^APIs/ }).click()
  await at(page, 'Pick one')
  await page.getByTitle('POST /api/orders').click()
  await at(page, 'See its path')
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Show calls in order' }).click()
  await finish(page)
})

test('guide: the whole project', async ({ page }) => {
  await learn(page, 'project-view')
  await next(page)
  await page.getByRole('complementary', { name: 'Details' }).getByRole('button', { name: /POST\s*\/api\/orders/ }).click()
  await at(page, 'Across all services')
  await next(page)
  await page.locator('[data-kind="topic"]').filter({ hasText: 'order.placed' }).click()
  await at(page, 'Publishers and consumers')
  await next(page)
  await page.getByLabel('Show catalog-service').uncheck()
  await at(page, 'Keep the neighbours in sight')
  await page.getByLabel('Show who else they talk to').check()
  await finish(page)
})

test('guide: build your first design', async ({ page }) => {
  await learn(page, 'first-design')
  for (const [i, name] of ['Client', 'Service', 'Relational Database'].entries()) {
    await at(page, ['Add a client', 'Add a service', 'Add a database'][i]!)
    await dragPaletteItemToCanvas(page, page.getByTitle(`Drag to add a ${name}`, { exact: true }), { x: 40 + i * 210, y: 200 })
  }
  await at(page, 'Connect them')
  await expect(nodes(page)).toHaveCount(3)
  await guide(page).getByRole('button', { name: 'Skip' }).click()
  await page.getByRole('button', { name: 'Simulate', exact: true }).click()
  await at(page, 'Find the limit')
  await guide(page).getByRole('button', { name: 'Skip' }).click()
  await finish(page)
})

test('guide: survive losing a zone', async ({ page }) => {
  await learn(page, 'lose-a-zone')
  const node = (name: string) => nodes(page).filter({ hasText: name })
  const simulate = () => page.getByRole('button', { name: 'Simulate', exact: true }).click()
  const loseZone = async () => {
    await page.getByLabel('What fails').selectOption({ label: 'Lose a zone' })
    await page.getByLabel('Where').selectOption({ label: 'Zone A' })
    await page.getByRole('button', { name: 'Add failure' }).click()
  }
  await simulate()
  await at(page, 'Lose Zone A')
  await loseZone()
  await at(page, 'Go back')
  await expect(node('App service')).toContainText('DOWN')
  await page.getByTitle('Remove', { exact: true }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  for (const [name, step] of [['App service', 'Spread the service'], ['Main DB', 'Spread the database']] as const) {
    await at(page, step)
    await node(name).click()
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name)
    await page.getByLabel('Replicas', { exact: true }).fill('2')
    await page.keyboard.press('Enter')
    await page.getByTestId('runs-in').getByLabel('Zone B').check()
  }
  await at(page, 'Lose Zone A again')
  await simulate()
  await loseZone()
  await finish(page)
  await expect(node('App service')).toContainText('80%')
})
