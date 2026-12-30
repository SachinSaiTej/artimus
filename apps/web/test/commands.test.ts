import { describe, expect, it, vi } from 'vitest'
import { findCommands, openCommands, type Command } from '@/commands/commands'
import { InMemoryRepository } from '@/persistence'

const command = (label: string, extra: Partial<Command> = {}): Command => ({ id: label, group: 'Do', label, run: () => {}, ...extra })
const labels = (list: Command[]) => list.map((c) => c.label)

describe('findCommands', () => {
  const list = [command('Orders DB', { group: 'Go to', hint: 'Relational database' }), command('Export PNG image', { keywords: 'download' }), command('Order Service', { group: 'Go to' }), command('Reorder')]

  it('shows everything before anything is typed', () => {
    expect(findCommands(list, '  ')).toEqual(list)
  })
  it('puts names that start with the text first, then words, then the middle of words', () => {
    expect(labels(findCommands([command('Reorder'), command('Show order'), command('Order')], 'order'))).toEqual(['Order', 'Show order', 'Reorder'])
  })
  it('needs every word, in any place', () => {
    expect(labels(findCommands(list, 'database ORDERS'))).toEqual(['Orders DB'])
    expect(labels(findCommands(list, 'download'))).toEqual(['Export PNG image'])
    expect(findCommands(list, 'orders nothing')).toEqual([])
  })
})

it('offers every other design, and whole projects with two or more', async () => {
  const repo = new InMemoryRepository()
  const shop = await repo.createProject({ name: 'Shop' })
  const a = await repo.createArchitecture({ projectId: shop.id, name: 'A' })
  const b = await repo.createArchitecture({ projectId: shop.id, name: 'B' })
  const solo = await repo.createProject({ name: 'Solo' })
  await repo.createArchitecture({ projectId: solo.id, name: 'C' })
  const old = await repo.createProject({ name: 'Old' })
  await repo.createArchitecture({ projectId: old.id, name: 'D' })
  await repo.setProjectArchived(old.id, true)

  const openArchitecture = vi.fn()
  const openProject = vi.fn()
  const found = await openCommands(repo, { openArchitecture, openProject }, a.id)
  expect(labels(found).sort()).toEqual(['B', 'C', 'Shop'])
  found.find((c) => c.label === 'B')!.run()
  found.find((c) => c.label === 'Shop')!.run()
  expect(openArchitecture).toHaveBeenCalledWith(b.id)
  expect(openProject).toHaveBeenCalledWith(shop.id)
})
