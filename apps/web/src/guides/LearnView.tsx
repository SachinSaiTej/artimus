/** A live example: the real app over a practice copy that exists only in this tab, with a guide on top. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadSampleProject, SAMPLE_PROJECT } from '../app/sample-project'
import { travel } from '../app/camera'
import type { Route } from '../app/router'
import { EditorApp } from '../editor/EditorApp'
import { InMemoryRepository } from '../persistence/in-memory-repository'
import { parseAalText } from '../persistence/io'
import { markGuideDone } from '../persistence/learning'
import type { ArtimusRepository } from '../persistence/repository'
import { ProjectView } from '../project/ProjectView'
import { GUIDES, guideById } from './catalog'
import { GuideLayer } from './GuideLayer'
import type { EditorState, Guide } from './types'

type Place = Extract<Route, { name: 'editor' | 'project' }>

async function practice({ start }: Guide): Promise<{ repo: ArtimusRepository; place: Place }> {
  const repo = new InMemoryRepository()
  const documents = start.open === 'design' ? [start.design()] : await loadSampleProject()
  const project = await repo.createProject({ name: start.open === 'design' ? 'Practice' : SAMPLE_PROJECT.name })
  const ids = new Map<string, string>()
  for (const raw of documents) {
    const result = parseAalText(JSON.stringify(raw))
    if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '))
    const { name } = result.aal.system
    const aal = start.open === 'service' && start.name === name && start.change ? start.change(result.aal) : result.aal
    ids.set(name, (await repo.createArchitecture({ projectId: project.id, name, aal })).id)
  }
  if (start.open === 'project') return { repo, place: { name: 'project', projectId: project.id } }
  const architectureId = start.open === 'service' ? ids.get(start.name) : [...ids.values()][0]
  if (!architectureId) throw new Error('The example is missing from the retail shop.')
  return { repo, place: { name: 'editor', architectureId } }
}

export function LearnView({ guideId, onLeave }: { guideId: string; onLeave: () => void }) {
  const guide = guideById(guideId)
  const [run, setRun] = useState(0)
  useEffect(() => {
    if (!guide) return onLeave()
    const before = document.title
    document.title = `${guide.title} · Artimus`
    return () => void (document.title = before)
  }, [guide, onLeave])
  return guide ? <Example key={run} guide={guide} onLeave={onLeave} onAgain={() => setRun((n) => n + 1)} /> : null
}

function Example({ guide, onLeave, onAgain }: { guide: Guide; onLeave: () => void; onAgain: () => void }) {
  const [repo, setRepo] = useState<ArtimusRepository | null>(null)
  const [place, setPlace] = useState<Place | null>(null)
  const [error, setError] = useState<string | null>(null)
  const editor = useRef<EditorState | null>(null)

  useEffect(() => {
    let cancelled = false
    practice(guide).then(
      (ready) => {
        if (cancelled) return
        setRepo(ready.repo)
        setPlace(ready.place)
      },
      (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)),
    )
    return () => void (cancelled = true)
  }, [guide])

  const go = (to: Place) => {
    if (!place) return
    if (to.name !== 'editor' || place.name !== 'editor' || to.architectureId !== place.architectureId) editor.current = null
    travel(place, to, () => setPlace(to))
  }
  const editorState = useCallback(() => editor.current, [])
  const reporting = useMemo(() => ({ rate: guide.rate, onState: (state: EditorState) => void (editor.current = state) }), [guide])
  const finished = useCallback(() => markGuideDone(guide.id), [guide])

  if (error) {
    return <div role="alert" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--color-muted)', fontSize: 14 }}>The example could not be opened: {error}</div>
  }
  if (!repo || !place) return null

  const openProject = (projectId: string) => go({ name: 'project', projectId })
  const openArchitecture = (architectureId: string) => go({ name: 'editor', architectureId })
  return (
    <>
      {place.name === 'project' ? (
        <ProjectView key={place.projectId} repo={repo} projectId={place.projectId} code={place.code} onCode={(code) => go({ name: 'project', projectId: place.projectId, ...(code ? { code } : {}) })} onBack={onLeave} onOpenArchitecture={openArchitecture} onOpenProject={openProject} />
      ) : (
        <EditorApp key={place.architectureId} repo={repo} architectureId={place.architectureId} code={place.code} onCode={(code) => go({ name: 'editor', architectureId: place.architectureId, ...(code ? { code } : {}) })} onBack={onLeave} onOpenArchitecture={openArchitecture} onOpenProject={openProject} guide={reporting} />
      )}
      <GuideLayer guide={guide} next={GUIDES[GUIDES.indexOf(guide) + 1]} editorState={editorState} onFinished={finished} onAgain={onAgain} />
    </>
  )
}
