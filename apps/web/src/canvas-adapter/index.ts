/**
 * Public surface of the rendering backend. The application imports the seam
 * types and the concrete `Canvas` from here — never tldraw, never the tldraw/
 * internals. Everything tldraw-specific lives below this barrel.
 */
export { TldrawCanvas as Canvas } from './tldraw/TldrawCanvas'
export type {
  CanvasRenderer,
  CanvasRendererProps,
  CanvasEvents,
  CanvasSelection,
} from './canvas-renderer'
