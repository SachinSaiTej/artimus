/** Mermaid in and out, C4 out, and the text beside the diagram. */
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { createProject, edges, nodes, openSample } from './helpers'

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
