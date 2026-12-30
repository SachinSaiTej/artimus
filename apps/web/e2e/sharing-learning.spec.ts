/** Mermaid in and out, C4 out, the text beside the diagram, and the walkthroughs. */
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { createProject, dragPaletteItemToCanvas, edges, nodes, openSample } from './helpers'

const node = (page: Page, name: string) => page.locator('.react-flow__node-component').filter({ hasText: name })

async function exported(page: Page, format: RegExp) {
  await page.getByRole('button', { name: 'Export' }).click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: format }).click()])
  return { name: download.suggestedFilename(), text: await readFile((await download.path())!, 'utf8') }
}

test('a design goes out as Mermaid and C4, and comes back from Mermaid', async ({ page }) => {
  await openSample(page)
  const c4 = await exported(page, /C4/)
  expect(c4.name).toBe('e-commerce-checkout.dsl')
  expect(c4.text).toContain('softwareSystem "E-commerce Checkout"')
  const mermaid = await exported(page, /Mermaid/)
  expect(mermaid.name).toBe('e-commerce-checkout.mmd')

  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  await page.getByRole('button', { name: 'Import Mermaid' }).click()
  await page.getByLabel('Mermaid text').fill(mermaid.text)
  await expect(page.getByRole('status')).toContainText('9 components and 9 connections')
  await expect(page.getByLabel('Name')).toHaveValue('E-commerce Checkout')
  await page.getByRole('button', { name: 'Create the design' }).click()
  await expect(nodes(page)).toHaveCount(9)
  await expect(edges(page)).toHaveCount(9)
})

test('types of a hand-written flowchart are guesses to check first', async ({ page }) => {
  await createProject(page)
  await page.getByRole('button', { name: 'Import Mermaid' }).click()
  await page.getByLabel('Mermaid text').fill('sequenceDiagram\n A->>B: hi')
  await expect(page.getByRole('alert')).toContainText('Only flowcharts')
  await page.getByLabel('Mermaid text').fill('graph LR\n  u((User)) --> o[Orders]\n  o --> r[(Redis)]\n  ??? what')
  const rows = page.getByTestId('mermaid-row')
  await expect(rows.first()).toContainText('Orders')
  await expect(rows.first()).toContainText('nothing points to a type')
  await expect(page.getByLabel('Type of Redis')).toHaveValue('cache')
  await expect(page.getByTestId('mermaid-skipped')).toContainText('??? what')
  await page.getByLabel('Type of Orders').selectOption('worker')
  await page.getByLabel('Name').fill('From a chart')
  await page.getByRole('button', { name: 'Create the design' }).click()
  await expect(nodes(page)).toHaveCount(3)
  await node(page, 'Orders').click()
  await expect(page.getByText('Worker', { exact: true }).first()).toBeVisible()
})

test('the text and the diagram follow each other, and mistakes change nothing', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'AAL text' }).click()
  const text = page.getByRole('textbox', { name: 'AAL text' })
  await expect(text).toHaveValue(/"Orders DB"/)

  const original = await text.inputValue()
  await text.fill(original.replace('"Orders DB"', '"Orders store"'))
  await expect(node(page, 'Orders store')).toHaveCount(1)
  await page.getByTitle(/^Undo/).click()
  await expect(node(page, 'Orders DB')).toHaveCount(1)
  await expect(text).toHaveValue(/"Orders DB"/)

  await text.fill(original.replace('"components": [', '"components": [,'))
  await expect(page.getByTestId('text-problems')).toContainText('Invalid JSON')
  await expect(nodes(page)).toHaveCount(9)
  await page.getByRole('button', { name: "Back to the diagram's text" }).click()
  await expect(text).toHaveValue(original)

  await node(page, 'Orders DB').click()
  await page.keyboard.press('Delete')
  await expect(text).not.toHaveValue(/"Orders DB"/)
})

test('a walkthrough needs no project and ticks itself off', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Walkthroughs' }).click()
  await page.getByTestId('walkthrough-first-design').click()
  const panel = page.getByTestId('walkthrough')
  await expect(panel).toContainText('Step 1 of 6')
  for (const [i, name] of ['Client', 'Service', 'Relational Database'].entries()) await dragPaletteItemToCanvas(page, page.getByTitle(`Drag to add a ${name}`, { exact: true }), { x: 40 + i * 210, y: 200 })
  await expect(panel).toContainText('Step 4 of 6')
  await panel.getByRole('button', { name: 'Skip this step' }).click()
  await page.getByRole('button', { name: 'Simulate' }).click()
  await expect(panel).toContainText('Step 6 of 6')
  await panel.getByRole('button', { name: 'Skip this step' }).click()
  await expect(page.getByTestId('walkthrough-learned')).toBeVisible()
  await panel.getByRole('button', { name: 'Close the walkthrough' }).click()
  await expect(panel).toHaveCount(0)
  await expect(nodes(page)).toHaveCount(3)
})

test('losing a zone, step by step', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Walkthroughs' }).click()
  await page.getByTestId('walkthrough-lose-a-zone').click()
  const panel = page.getByTestId('walkthrough')
  const loseZone = async () => {
    await page.getByRole('button', { name: 'Simulate' }).click()
    await page.getByLabel('What fails').selectOption({ label: 'Lose a zone' })
    await page.getByLabel('Where').selectOption({ label: 'Zone A' })
    await page.getByRole('button', { name: 'Add failure' }).click()
  }
  await loseZone()
  await expect(panel).toContainText('Step 2 of 5')
  await expect(node(page, 'App service')).toContainText('DOWN')
  await page.getByTitle('Remove', { exact: true }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(panel).toContainText('Step 3 of 5')
  for (const name of ['App service', 'Main DB']) {
    await node(page, name).click()
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name)
    await page.getByLabel('Replicas', { exact: true }).fill('2')
    await page.keyboard.press('Enter')
    await page.getByTestId('runs-in').getByLabel('Zone B').check()
  }
  await expect(panel).toContainText('Step 5 of 5')
  await loseZone()
  await expect(panel).toContainText('All steps done')
  await expect(node(page, 'App service')).toContainText('80%')
})
