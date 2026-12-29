import { expect, type Locator, type Page } from '@playwright/test'

export const SAMPLE_COMPONENT_COUNT = 9
export const SAMPLE_CONNECTION_COUNT = 9

/** Fresh context → empty IndexedDB. Create a project so the architectures panel is usable. */
export async function createProject(page: Page, name = 'E2E Project') {
  await page.goto('/')
  await page.getByTitle('New project').click()
  const input = page.getByPlaceholder('Project name')
  await input.fill(name)
  await input.press('Enter')
  await expect(page.getByText(name).first()).toBeVisible()
}

/** Create a project and open the bundled sample architecture in the editor. */
export async function openSample(page: Page) {
  await createProject(page)
  await page.getByRole('button', { name: /Load sample/ }).first().click()
  await expect(page.locator('.react-flow__node')).toHaveCount(SAMPLE_COMPONENT_COUNT)
}

export const nodes = (page: Page) => page.locator('.react-flow__node')
export const edges = (page: Page) => page.locator('.react-flow__edge')

/**
 * HTML5 drag-and-drop from a palette item onto the canvas pane at an offset.
 * Playwright's `dragTo` is unreliable for native DnD, so dispatch the real
 * dragstart → dragover → drop sequence with one shared DataTransfer; the app's
 * own handlers (Palette.onDragStart, Canvas.onDrop) do the work.
 */
export async function dragPaletteItemToCanvas(page: Page, item: Locator, offset: { x: number; y: number }) {
  const pane = page.locator('.react-flow__pane')
  const box = (await pane.boundingBox())!
  const clientX = box.x + offset.x
  const clientY = box.y + offset.y
  const dataTransfer = await page.evaluateHandle(() => new DataTransfer())
  await item.dispatchEvent('dragstart', { dataTransfer })
  await pane.dispatchEvent('dragover', { dataTransfer, clientX, clientY })
  await pane.dispatchEvent('drop', { dataTransfer, clientX, clientY })
  await item.dispatchEvent('dragend', { dataTransfer })
}
