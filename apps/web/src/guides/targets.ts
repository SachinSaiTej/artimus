/** Places that guides point at, and what they ask the simulator. */
import type { EditorState } from './types'

export const node = (id: string) => `.react-flow__node[data-id="${id}"]`
export const service = (name: string) => `.react-flow__node:has([aria-label$="what is inside ${name}"])`
export const palette = (name: string) => `[title="Drag to add a ${name}"]`
export const CANVAS = '.react-flow'
export const RATE = '[data-testid="simulate-scroll"] >> has:Arrival rate'
export const FAILURE = ['[aria-label="What fails"]', '[aria-label="Where"]', 'text:Add failure']
export const SIMULATE = 'text:Simulate'
export const EDIT = 'text:Edit'

export const running = (editor: EditorState | null) => editor?.mode === 'simulate' && editor.result !== null
export const overloaded = (editor: EditorState | null) => editor?.mode === 'simulate' && (editor.result?.components.some((c) => c.status === 'overloaded') ?? false)
export const calm = (editor: EditorState | null) => running(editor) && !overloaded(editor)
export const component = (editor: EditorState | null, id: string) => editor?.doc.components.find((c) => c.id === id)
export const lostRegion = (editor: EditorState | null) => editor?.mode === 'simulate' && editor.faults.some((f) => f.kind === 'region_outage')
