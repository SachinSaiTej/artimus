/**
 * SPIKE-ONLY (editor-library evaluation). Safe to delete with the rest of
 * src/spike/ and src/canvas-adapter/_spike/ once the editor library is chosen.
 *
 * A tiny, AAL-flavoured component palette shared by both the React Flow and the
 * tldraw spikes so the comparison is apples-to-apples.
 */
export const SPIKE_DND_MIME = 'application/artimus-spike'

export type SpikeCategory = 'Networking' | 'Services' | 'Data' | 'Messaging'

/** tldraw's named palette colors (TLDefaultColorStyle subset). */
export type TlColor = 'violet' | 'green' | 'yellow' | 'red' | 'blue' | 'grey'

export interface SpikeComponent {
  /** AAL-style, vendor-neutral, snake_case type id. */
  type: string
  label: string
  category: SpikeCategory
  /** hex accent for the React Flow custom node */
  accent: string
  /** mapped named color for the tldraw geo shape */
  tlColor: TlColor
}

export const SPIKE_PALETTE: SpikeComponent[] = [
  { category: 'Networking', type: 'api_gateway', label: 'API Gateway', accent: '#a78bfa', tlColor: 'violet' },
  { category: 'Networking', type: 'load_balancer', label: 'Load Balancer', accent: '#a78bfa', tlColor: 'violet' },
  { category: 'Networking', type: 'cdn', label: 'CDN', accent: '#a78bfa', tlColor: 'violet' },
  { category: 'Services', type: 'service', label: 'Service', accent: '#34d399', tlColor: 'green' },
  { category: 'Services', type: 'worker', label: 'Worker', accent: '#34d399', tlColor: 'green' },
  { category: 'Data', type: 'relational_database', label: 'Database', accent: '#fbbf24', tlColor: 'yellow' },
  { category: 'Data', type: 'cache', label: 'Cache', accent: '#f87171', tlColor: 'red' },
  { category: 'Data', type: 'object_storage', label: 'Object Storage', accent: '#fbbf24', tlColor: 'yellow' },
  { category: 'Messaging', type: 'message_queue', label: 'Message Queue', accent: '#60a5fa', tlColor: 'blue' },
  { category: 'Messaging', type: 'event_stream', label: 'Event Bus', accent: '#60a5fa', tlColor: 'blue' },
]

export const SPIKE_CATEGORIES: SpikeCategory[] = ['Networking', 'Services', 'Data', 'Messaging']

export interface SpikeSelection {
  id: string
  label: string
  type: string
  engine: string
}
