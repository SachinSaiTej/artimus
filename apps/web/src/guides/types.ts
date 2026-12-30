import type { AalDocument } from '@artimus/aal-spec'
import type { Fault, SimulationResult } from '@artimus/simulation-engine'

/** What the editor reports while a guide runs in it. */
export interface EditorState {
  doc: AalDocument
  mode: 'edit' | 'simulate'
  rate: number
  /** The last result; only meaningful while simulating. */
  result: SimulationResult | null
  faults: Fault[]
}

/** What a step can look at to tell whether it is done. */
export interface GuideView {
  /** Null outside the editor. */
  editor: EditorState | null
  /** Whether something is on screen. See find.ts for how targets are written. */
  see: (target: string) => boolean
  /** The value of a field on screen, or ''. */
  value: (target: string) => string
}

export interface GuideStep {
  title: string
  text: string
  /** What to light up, now. The card sits next to the first one. */
  target?: string[] | ((view: GuideView) => string[])
  /** Done however the user got there. Without it, the step only explains and has a Next button. */
  done?: (view: GuideView) => boolean
  /** Something the user cannot do alone here, such as having a file at hand. */
  action?: { label: string; run: () => void | Promise<void> }
}

/** What the live example opens. Always a copy that lives only in that tab. */
export type GuideStart =
  | { open: 'project' }
  /** `change` prepares the copy, for features the shop itself does not use. */
  | { open: 'service'; name: string; change?: (doc: AalDocument) => AalDocument }
  | { open: 'design'; design: () => AalDocument }

export interface Guide {
  id: string
  title: string
  summary: string
  start: GuideStart
  /** Requests per second when the simulator is first opened. */
  rate?: number
  steps: GuideStep[]
  /** Shown at the end. */
  learned: string
}

/** A feature that needs the user's own files or terminal, so there is no live example. */
export interface Explained {
  id: string
  title: string
  summary: string
  how: string
}

export interface FeatureGroup {
  title: string
  features: (Guide | Explained)[]
}
