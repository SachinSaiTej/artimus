/** Opens a share link: the editor in read-only mode over a copy that lives only in memory. */
import { useEffect, useState } from 'react'
import type { AalDocument } from '@artimus/aal-spec'
import { EditorApp } from '../editor/EditorApp'
import { InMemoryRepository } from '../persistence/in-memory-repository'
import type { ArtimusRepository } from '../persistence/repository'
import { readShareLink } from './link'

const COPIES_PROJECT = 'Shared with me'

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; aal: AalDocument; viewer: ArtimusRepository; architectureId: string }

export function SharedView({
  payload,
  repo,
  onBack,
  onOpenArchitecture,
}: {
  payload: string
  /** Where "Save a copy" stores the design. */
  repo: ArtimusRepository
  onBack: () => void
  onOpenArchitecture: (id: string) => void
}) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const open = async (): Promise<State> => {
      const aal = await readShareLink(payload)
      const viewer = new InMemoryRepository()
      const project = await viewer.createProject({ name: COPIES_PROJECT })
      const architecture = await viewer.createArchitecture({ projectId: project.id, name: aal.system.name, aal })
      return { status: 'ready', aal, viewer, architectureId: architecture.id }
    }
    setState({ status: 'loading' })
    open()
      .catch((error: unknown): State => ({ status: 'error', message: error instanceof Error ? error.message : String(error) }))
      .then((next) => {
        if (!cancelled) setState(next)
      })
    return () => {
      cancelled = true
    }
  }, [payload])

  if (state.status !== 'ready') {
    return (
      <div role={state.status === 'error' ? 'alert' : 'status'} style={noteStyle}>
        <div style={{ maxWidth: 420, textAlign: 'center' }}>
          {state.status === 'loading' ? 'Opening the shared design…' : state.message}
          {state.status === 'error' && (
            <button type="button" onClick={onBack} style={{ display: 'block', margin: '14px auto 0', border: 0, background: 'transparent', color: 'var(--color-accent)', cursor: 'pointer', fontSize: 13 }}>
              Go to my projects
            </button>
          )}
        </div>
      </div>
    )
  }

  const saveCopy = async () => {
    try {
      const existing = (await repo.listProjects()).find((p) => p.name === COPIES_PROJECT)
      const project = existing ?? (await repo.createProject({ name: COPIES_PROJECT }))
      const saved = await repo.createArchitecture({ projectId: project.id, name: state.aal.system.name, aal: state.aal })
      onOpenArchitecture(saved.id)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <>
      <EditorApp
        repo={state.viewer}
        architectureId={state.architectureId}
        onBack={onBack}
        onOpenArchitecture={onOpenArchitecture}
        shared={{ onSaveCopy: () => void saveCopy() }}
      />
      {saveError && (
        <div role="alert" style={{ position: 'absolute', top: 60, left: '50%', transform: 'translateX(-50%)', zIndex: 40, padding: '8px 14px', borderRadius: 8, background: 'var(--color-surface)', color: '#f87171', fontSize: 12.5 }}>
          The copy could not be saved: {saveError}
        </div>
      )}
    </>
  )
}

const noteStyle: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'grid',
  placeItems: 'center',
  background: 'var(--color-background)',
  color: 'var(--color-muted)',
  fontFamily: 'var(--font-sans)',
  fontSize: 14,
  lineHeight: 1.5,
}
