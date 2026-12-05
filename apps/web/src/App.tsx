import { ArchitectureCanvas } from '@/canvas/ArchitectureCanvas'
import { TopBar } from '@/components/layout/TopBar'
import { StatusBanner } from '@/components/layout/StatusBanner'
import { InspectorPanel } from '@/components/inspector/InspectorPanel'

/**
 * Application shell: top bar, a full-bleed architecture canvas, and a read-only
 * inspector. The shell knows nothing about the rendering backend — it renders
 * <ArchitectureCanvas /> and lets the seam handle the rest.
 */
export default function App() {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--color-background)]">
      <TopBar />
      <StatusBanner />
      <div className="flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1 bg-[var(--color-canvas)]">
          <ArchitectureCanvas className="absolute inset-0" />
        </main>
        <InspectorPanel />
      </div>
    </div>
  )
}
