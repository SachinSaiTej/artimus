/**
 * Projects → Architectures home. The landing view: browse projects, create /
 * rename / duplicate / archive them, and create / open / rename / delete / import
 * architectures. Opening an architecture routes into the editor. All storage goes
 * through the ArtimusRepository seam.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Boxes,
  Plus,
  FolderOpen,
  Pencil,
  Copy,
  Archive,
  ArchiveRestore,
  Trash2,
  Upload,
  FileJson,
  Sparkles,
  LayoutTemplate,
  Target,
  Workflow,
  Download,
  RotateCcw,
  FileCode,
} from 'lucide-react'
import { parseAalText } from '../persistence/io'
import sampleAal from '../assets/ecommerce-checkout.aal.json'
import { TEMPLATES, type TemplateInfo } from './templates'
import { loadSampleProject, SAMPLE_PROJECT } from './sample-project'
import { ReimportDialog } from './ReimportDialog'
import { count, RestoreDialog } from './RestoreDialog'
import { pickJsonFile } from './pick-file'
import { CommandButton, CommandPalette } from '../commands/CommandPalette'
import { openCommands, type Command } from '../commands/commands'
import { backupFileName, planRestore, readBackup, workspaceToAdd, writeBackup, type Backup, type RestorePlan } from '../persistence/backup'
import { downloadTextFile } from '../editor/download'
import { existingFor, fromCode, updateFromImport } from '../persistence/reimport'
import type { AalDocument } from '@artimus/aal-spec'
import { TemplateGallery } from './TemplateGallery'
import { ChallengeGallery } from './ChallengeGallery'
import { FeaturesButton } from './FeaturesButton'
import { textButton } from '../project/panel-styles'
import { MermaidDialog } from './MermaidDialog'
import { navigate, toFeatures } from './router'
import { arrange } from '../formats/arrange'
import { CHALLENGES, challengeStart, type ChallengeInfo } from '../challenges/challenges'
import type { Architecture, Place, Project } from '../persistence/repository'
import type { PlacesRepository } from '../persistence/places-repository'
import { useAccount } from '../account/account-context'
import { rememberCopyOffered, wasCopyOffered } from '../account/api'
import { CopyToAccountDialog, type Copyable } from '../account/CopyToAccountDialog'

interface Imported {
  name: string
  aal: AalDocument
}

export function Dashboard({
  repo,
  onOpenArchitecture,
  onOpenProject,
}: {
  repo: PlacesRepository
  onOpenArchitecture: (architectureId: string) => void
  onOpenProject: (projectId: string) => void
}) {
  const [projects, setProjects] = useState<Project[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [architectures, setArchitectures] = useState<Architecture[]>([])
  const [showArchived, setShowArchived] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showTemplates, setShowTemplates] = useState(false)
  const [showChallenges, setShowChallenges] = useState(false)
  const [importingMermaid, setImportingMermaid] = useState(false)
  /** Imported documents that wait for an answer, because some are already in the project. */
  const [waiting, setWaiting] = useState<{ projectId: string; imported: Imported[]; names: string[] } | null>(null)
  const { ready, user, problem, refresh } = useAccount()
  const userId = user?.id ?? null
  const [offer, setOffer] = useState<Copyable[] | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** A backup file that was read and waits for an answer. */
  const [restoring, setRestoring] = useState<{ backup: Backup; plan: RestorePlan } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const selected = projects.find((p) => p.id === selectedId) ?? null

  const loadProjects = useCallback(
    async (keepSelection?: string) => {
      const list = await repo.listProjects({ includeArchived: showArchived })
      setProjects(list)
      setSelectedId((current) => {
        const next = keepSelection ?? current
        if (next && list.some((p) => p.id === next)) return next
        return list[0]?.id ?? null
      })
    },
    [repo, showArchived],
  )

  const loadArchitectures = useCallback(
    async (projectId: string) => {
      setArchitectures(await repo.listArchitectures(projectId))
    },
    [repo],
  )

  // Again when someone signs in or out: other projects are there then.
  useEffect(() => {
    loadProjects().catch((e) => setError(String(e)))
  }, [loadProjects, ready, userId])

  useEffect(() => {
    if (!userId || wasCopyOffered(userId)) return
    let cancelled = false
    repo
      .readWorkspace('browser')
      .then(({ projects: here, architectures: designs }) => {
        if (cancelled || here.length === 0) return
        setOffer(here.map((project) => {
          const inside = designs.filter((a) => a.projectId === project.id)
          return { project, designs: inside.length, fromCode: inside.some((a) => fromCode(a.aal)) }
        }))
      })
      .catch((e) => setError(String(e)))
    return () => {
      cancelled = true
    }
  }, [repo, userId])
  const closeOffer = () => {
    if (userId) rememberCopyOffered(userId)
    setOffer(null)
  }

  useEffect(() => {
    if (selectedId) loadArchitectures(selectedId).catch((e) => setError(String(e)))
    else setArchitectures([])
  }, [selectedId, loadArchitectures])

  // --- Project actions ---
  const copyProjects = async (ids: string[], to: Place) => {
    setError(null)
    setNotice(null)
    const copies = await repo.copyProjects(ids, to)
    await loadProjects(copies.find((p) => !p.archived)?.id)
    const [where, from] = to === 'account' ? ['your account', 'this browser'] : ['this browser', 'your account']
    setNotice(`Copied ${count(copies.length, 'project')} to ${where}. From now on, a change in one place does not change the other. What is in ${from} stays there until you delete it.`)
  }
  const deleteProject = async (p: Project) => {
    const designs = (await repo.listArchitectures(p.id)).length
    if (!confirm(`Delete "${p.name}" and its ${count(designs, 'design')}${userId ? ` from ${p.place === 'account' ? 'your account' : 'this browser'}` : ''}? This cannot be undone.`)) return
    await repo.deleteProject(p.id)
    await loadProjects()
  }
  const createProject = async (name: string, place: Place) => {
    const project = await repo.createProject({ name, place })
    await loadProjects(project.id)
  }
  const renameProject = async (id: string, name: string) => {
    await repo.renameProject(id, name)
    await loadProjects(id)
  }
  const duplicateProject = async (id: string) => {
    const copy = await repo.duplicateProject(id)
    await loadProjects(copy.id)
  }
  const toggleArchive = async (p: Project) => {
    await repo.setProjectArchived(p.id, !p.archived)
    await loadProjects()
  }

  // --- Architecture actions ---
  const createArchitecture = async (name: string) => {
    if (!selectedId) return
    const arch = await repo.createArchitecture({ projectId: selectedId, name })
    onOpenArchitecture(arch.id)
  }
  const renameArchitecture = async (id: string, name: string) => {
    await repo.renameArchitecture(id, name)
    if (selectedId) await loadArchitectures(selectedId)
  }
  const deleteArchitecture = async (id: string) => {
    await repo.deleteArchitecture(id)
    if (selectedId) await loadArchitectures(selectedId)
  }

  /** Bundled documents go through the same validation boundary as a user import. */
  const createFromBundled = async (raw: unknown, fallbackName: string, label: string) => {
    if (!selectedId) return
    setError(null)
    const result = parseAalText(JSON.stringify(raw))
    if (!result.ok) {
      setError(`${label} failed to load: ${result.errors.map((e) => e.message).join('; ')}`)
      return
    }
    const arch = await repo.createArchitecture({
      projectId: selectedId,
      name: result.aal.system.name || fallbackName,
      aal: result.aal,
    })
    onOpenArchitecture(arch.id)
  }
  const loadSample = () => createFromBundled(sampleAal, 'E-commerce Checkout (sample)', 'Sample')
  const createFromTemplate = (t: TemplateInfo) => {
    setShowTemplates(false)
    return createFromBundled(t.raw, t.title, `Template "${t.title}"`)
  }

  const startChallenge = (c: ChallengeInfo) => {
    setShowChallenges(false)
    return createFromBundled(challengeStart(c), c.title, `Challenge "${c.title}"`)
  }

  /** Throws with the reason, which the dialog shows. */
  const createFromMermaid = async (doc: AalDocument) => {
    if (!selectedId) return
    const result = parseAalText(JSON.stringify(await arrange(doc)))
    if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '))
    const arch = await repo.createArchitecture({ projectId: selectedId, name: result.aal.system.name, aal: result.aal })
    onOpenArchitecture(arch.id)
  }

  const openSampleProject = async () => {
    setShowTemplates(false)
    setError(null)
    const documents = (await loadSampleProject()).map((raw) => parseAalText(JSON.stringify(raw)))
    const project = await repo.createProject({ name: SAMPLE_PROJECT.name })
    for (const result of documents) {
      if (!result.ok) throw new Error(`The sample project failed to load: ${result.errors.map((e) => e.message).join('; ')}`)
      await repo.createArchitecture({ projectId: project.id, name: result.aal.system.name, aal: result.aal })
    }
    onOpenProject(project.id)
  }

  /** Files such as one per service all go into the open project. All or nothing. */
  const importFiles = async (files: File[]) => {
    if (!selectedId) return
    setError(null)
    const read = await Promise.all(files.map(async (file) => ({ file, result: parseAalText(await file.text()) })))
    const failed = read.flatMap(({ file, result }) => (result.ok ? [] : [`${file.name}: ${result.errors.map((e) => e.message).join('; ')}`]))
    if (failed.length > 0) {
      setError(`Import failed${files.length > 1 ? ', nothing was added' : ''}. ${failed.join(' · ')}`)
      return
    }
    const imported = read.flatMap(({ file, result }) => (result.ok ? [{ name: result.aal.system.name || file.name.replace(/(\.aal)?\.json$/i, '') || 'Imported', aal: result.aal }] : []))
    const names = imported.filter((i) => existingFor(architectures, i.aal)).map((i) => i.name)
    if (names.length > 0) setWaiting({ projectId: selectedId, imported, names })
    else await addImported(selectedId, imported, false)
  }

  const addImported = async (projectId: string, imported: Imported[], update: boolean) => {
    const existing = await repo.listArchitectures(projectId)
    let added: string | null = null
    for (const { name, aal } of imported) {
      const current = update ? existingFor(existing, aal) : undefined
      if (current) await updateFromImport(repo, current, aal)
      else added = (await repo.createArchitecture({ projectId, name, aal })).id
    }
    if (imported.length === 1 && added) onOpenArchitecture(added)
    else await loadArchitectures(projectId)
  }
  const answerWaiting = (update: boolean) => {
    if (!waiting) return
    addImported(waiting.projectId, waiting.imported, update)
      .catch((err) => setError(String(err)))
      .finally(() => setWaiting(null))
  }

  // --- Backup and restore ---
  const backUp = async () => {
    setError(null)
    setNotice(null)
    const workspace = await repo.readWorkspace()
    downloadTextFile(backupFileName(), writeBackup(workspace))
    setNotice(`Backed up ${count(workspace.projects.length, 'project')} and ${count(workspace.architectures.length, 'design')}${problem ? ' of this browser, without your account' : userId ? ', from this browser and your account' : ''}. Keep the file somewhere safe: it holds everything, including code details.`)
  }
  const openBackup = async (file: File) => {
    setError(null)
    setNotice(null)
    const result = readBackup(await file.text())
    if (!result.ok) {
      setError(`Restore failed, nothing was added. ${result.error}`)
      return
    }
    setRestoring({ backup: result.backup, plan: planRestore(await repo.readWorkspace(), result.backup.workspace) })
  }
  const restore = async (includeCopies: boolean) => {
    if (!restoring) return
    try {
      const added = workspaceToAdd(restoring.backup.workspace, restoring.plan, includeCopies)
      await repo.addToWorkspace(added)
      const archived = added.projects.filter((p) => p.archived).length
      setNotice(`Restored ${count(added.projects.length, 'project')} and ${count(added.architectures.length, 'design')}.${archived > 0 ? ` ${archived} archived: use Show archived to see them.` : ''}`)
      await loadProjects(added.projects.find((p) => !p.archived)?.id)
    } catch (e) {
      setError(`Restore failed, nothing was added. ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setRestoring(null)
    }
  }
  const backUpFailed = (e: unknown) => setError(`Backup failed. ${String(e)}`)
  const commands = (): Command[] => [
    ...(selected
      ? [
          { id: 'template', group: 'Do', label: 'Start from a template', hint: selected.name, run: () => setShowTemplates(true) },
          { id: 'challenge', group: 'Do', label: 'Start a challenge', hint: selected.name, run: () => setShowChallenges(true) },
          { id: 'import', group: 'Do', label: 'Import JSON', hint: selected.name, keywords: 'aal file', run: () => fileInputRef.current?.click() },
          { id: 'mermaid', group: 'Do', label: 'Import a Mermaid flowchart', hint: selected.name, keywords: 'markdown diagram', run: () => setImportingMermaid(true) },
        ]
      : []),
    { id: 'features', group: 'Do', label: 'See all features', keywords: 'learn tutorial guide help walkthrough example', run: () => navigate(toFeatures()) },
    { id: 'backup', group: 'Do', label: 'Back up everything', keywords: 'download save export', run: () => void backUp().catch(backUpFailed) },
    { id: 'restore', group: 'Do', label: 'Restore a backup', run: pickBackup },
  ]
  const pickBackup = () => pickJsonFile((file) => void openBackup(file).catch((e) => setError(String(e))))

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--color-background)',
        color: 'var(--color-foreground)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          height: 52,
          flexShrink: 0,
          padding: '0 18px',
          borderBottom: '1px solid var(--color-line)',
        }}
      >
        <Boxes size={19} color="var(--color-accent)" />
        <span style={{ fontSize: 15, fontWeight: 700 }}>Artimus</span>
        <span style={{ fontSize: 12, color: 'var(--color-subtle)' }}>System Design Studio</span>
        <div style={{ flex: 1 }} />
        <CommandButton />
        <button type="button" onClick={() => void backUp().catch(backUpFailed)} title="Download all your projects as one file" style={headerButton}>
          <Download size={14} /> Back up
        </button>
        <button type="button" onClick={pickBackup} title="Add the projects from a backup file" style={headerButton}>
          <RotateCcw size={14} /> Restore
        </button>
      </header>

      {error && (
        <div
          style={{
            padding: '8px 18px',
            background: 'rgba(248,113,113,.1)',
            color: '#f87171',
            fontSize: 12.5,
            borderBottom: '1px solid var(--color-line)',
          }}
        >
          {error}
        </div>
      )}

      {problem && (
        <div role="alert" style={{ padding: '8px 18px', background: 'rgba(251,191,36,.1)', color: '#fbbf24', fontSize: 12.5, borderBottom: '1px solid var(--color-line)' }}>
          {problem} The projects in it are not shown. Those in this browser are.{' '}
          <button type="button" onClick={() => void refresh().then(() => loadProjects()).catch((e) => setError(String(e)))} style={{ padding: 0, border: 0, background: 'transparent', color: 'inherit', font: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>Try again</button>
        </div>
      )}

      {notice && (
        <div role="status" style={{ padding: '8px 18px', background: 'rgba(52,211,153,.1)', color: '#34d399', fontSize: 12.5, borderBottom: '1px solid var(--color-line)' }}>
          {notice}
        </div>
      )}

      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <ProjectsPanel
          projects={projects}
          signedIn={userId !== null}
          selectedId={selectedId}
          showArchived={showArchived}
          onSelect={setSelectedId}
          onToggleShowArchived={() => setShowArchived((v) => !v)}
          onCreate={createProject}
          onRename={renameProject}
          onDuplicate={duplicateProject}
          onToggleArchive={toggleArchive}
        />
        <ArchitecturesPanel
          project={selected}
          signedIn={userId !== null}
          onCopyTo={(p, to) => copyProjects([p.id], to).catch((e) => setError(`Nothing was copied. ${e instanceof Error ? e.message : String(e)}`))}
          onDeleteProject={(p) => void deleteProject(p).catch((e) => setError(String(e)))}
          architectures={architectures}
          onOpen={onOpenArchitecture}
          onOpenProject={onOpenProject}
          onOpenSampleProject={() => {
            openSampleProject().catch((err) => setError(String(err)))
          }}
          onCreate={createArchitecture}
          onRename={renameArchitecture}
          onDelete={deleteArchitecture}
          onImportClick={() => fileInputRef.current?.click()}
          onImportMermaid={() => setImportingMermaid(true)}
          onLoadSample={loadSample}
          onOpenTemplates={() => setShowTemplates(true)}
          onOpenChallenges={() => setShowChallenges(true)}
        />
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length > 0) importFiles(files).catch((err) => setError(String(err)))
        }}
      />
      {showTemplates && (
        <TemplateGallery
          templates={TEMPLATES}
          onPick={(t) => {
            createFromTemplate(t).catch((err) => setError(String(err)))
          }}
          onPickProject={() => {
            openSampleProject().catch((err) => setError(String(err)))
          }}
          onClose={() => setShowTemplates(false)}
        />
      )}
      {waiting && (
        <ReimportDialog
          names={waiting.names}
          onUpdate={() => answerWaiting(true)}
          onKeepBoth={() => answerWaiting(false)}
          onCancel={() => setWaiting(null)}
        />
      )}
      <CommandPalette commands={commands} more={() => openCommands(repo, { openArchitecture: onOpenArchitecture, openProject: onOpenProject })} />
      {offer && <CopyToAccountDialog choices={offer} onCopy={(ids) => copyProjects(ids, 'account').then(closeOffer)} onClose={closeOffer} />}
      {restoring && <RestoreDialog backup={restoring.backup} plan={restoring.plan} onRestore={restore} onCancel={() => setRestoring(null)} />}
      {importingMermaid && <MermaidDialog onCreate={createFromMermaid} onClose={() => setImportingMermaid(false)} />}
      {showChallenges && (
        <ChallengeGallery
          challenges={CHALLENGES}
          onPick={(c) => {
            startChallenge(c).catch((err) => setError(String(err)))
          }}
          onClose={() => setShowChallenges(false)}
        />
      )}
    </div>
  )
}

const headerButton: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 11px',
  borderRadius: 8,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-muted)',
  fontFamily: 'var(--font-sans)',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
}

/* --------------------------------- Projects -------------------------------- */

function ProjectsPanel({
  projects,
  signedIn,
  selectedId,
  showArchived,
  onSelect,
  onToggleShowArchived,
  onCreate,
  onRename,
  onDuplicate,
  onToggleArchive,
}: {
  projects: Project[]
  /** Then there are two places, and each has its own list. */
  signedIn: boolean
  selectedId: string | null
  showArchived: boolean
  onSelect: (id: string) => void
  onToggleShowArchived: () => void
  onCreate: (name: string, place: Place) => void
  onRename: (id: string, name: string) => void
  onDuplicate: (id: string) => void
  onToggleArchive: (p: Project) => void
}) {
  const [creating, setCreating] = useState<Place | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)

  const section = (title: string, place: Place, shown: Project[], empty: string) => (
    <section key={place} aria-label={title}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 6px 8px' }}>
        <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--color-subtle)' }}>{title}</span>
        <IconButton title={signedIn ? `New project in ${place === 'account' ? 'my account' : 'this browser'}` : 'New project'} onClick={() => setCreating(place)}>
          <Plus size={15} />
        </IconButton>
      </div>
      {creating === place && (
        <div style={{ padding: '2px 1px 6px' }}>
          <InlineEdit
            initial=""
            placeholder="Project name"
            onCommit={(name) => {
              setCreating(null)
              if (name) onCreate(name, place)
            }}
            onCancel={() => setCreating(null)}
          />
        </div>
      )}
      {shown.length === 0 && creating !== place && <div style={{ padding: '10px 8px 14px', fontSize: 12.5, lineHeight: 1.5, color: 'var(--color-subtle)' }}>{empty}</div>}
      {shown.map(projectRow)}
    </section>
  )

  const projectRow = (p: Project) => {
    const active = p.id === selectedId
    if (editingId === p.id) {
      return (
        <InlineEdit
          key={p.id}
          initial={p.name}
          onCommit={(name) => {
            if (name && name !== p.name) onRename(p.id, name)
            setEditingId(null)
          }}
          onCancel={() => setEditingId(null)}
        />
      )
    }
    return (
      <div
        key={p.id}
        onClick={() => onSelect(p.id)}
        className="dash-row"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 9px',
          borderRadius: 8,
          cursor: 'pointer',
          background: active ? 'var(--color-accent-muted)' : 'transparent',
          border: `1px solid ${active ? 'var(--color-line)' : 'transparent'}`,
          marginBottom: 2,
        }}
      >
        <FolderOpen
          size={15}
          color={active ? 'var(--color-accent)' : 'var(--color-subtle)'}
        />
        <span
          style={{
            flex: 1,
            fontSize: 13,
            color: p.archived ? 'var(--color-subtle)' : 'var(--color-foreground)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {p.name}
          {p.archived && (
            <span style={{ marginLeft: 6, fontSize: 10.5 }}>(archived)</span>
          )}
        </span>
        <span className="dash-row-actions" style={{ display: 'flex', gap: 2 }}>
          <IconButton
            title="Rename"
            onClick={(e) => {
              e.stopPropagation()
              setEditingId(p.id)
            }}
          >
            <Pencil size={13} />
          </IconButton>
          <IconButton
            title="Duplicate"
            onClick={(e) => {
              e.stopPropagation()
              onDuplicate(p.id)
            }}
          >
            <Copy size={13} />
          </IconButton>
          <IconButton
            title={p.archived ? 'Unarchive' : 'Archive'}
            onClick={(e) => {
              e.stopPropagation()
              onToggleArchive(p)
            }}
          >
            {p.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
          </IconButton>
        </span>
      </div>
    )
  }

  return (
    <aside
      style={{
        width: 264,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRight: '1px solid var(--color-line)',
        background: 'var(--color-background)',
      }}
    >
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 8px' }}>
        {signedIn ? (
          <>
            {section('My account', 'account', projects.filter((p) => p.place === 'account'), 'Nothing here yet. Create a project, or copy one from this browser.')}
            {section('This browser', 'browser', projects.filter((p) => p.place !== 'account'), 'Nothing here.')}
          </>
        ) : (
          section('Projects', 'browser', projects, 'No projects yet. Create one to get started.')
        )}
      </div>

      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '10px 14px',
          borderTop: '1px solid var(--color-line)',
          fontSize: 12,
          color: 'var(--color-muted)',
          cursor: 'pointer',
        }}
      >
        <input type="checkbox" checked={showArchived} onChange={onToggleShowArchived} />
        Show archived
      </label>
      <FeaturesButton />
    </aside>
  )
}

/* ------------------------------- Architectures ----------------------------- */

function ArchitecturesPanel({
  project,
  signedIn,
  onCopyTo,
  onDeleteProject,
  architectures,
  onOpen,
  onOpenProject,
  onOpenSampleProject,
  onCreate,
  onRename,
  onDelete,
  onImportClick,
  onImportMermaid,
  onLoadSample,
  onOpenTemplates,
  onOpenChallenges,
}: {
  project: Project | null
  signedIn: boolean
  onCopyTo: (project: Project, to: Place) => Promise<void>
  onDeleteProject: (project: Project) => void
  architectures: Architecture[]
  onOpen: (id: string) => void
  onOpenProject: (id: string) => void
  onOpenSampleProject: () => void
  onCreate: (name: string) => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
  onImportClick: () => void
  onImportMermaid: () => void
  onLoadSample: () => void
  onOpenTemplates: () => void
  onOpenChallenges: () => void
}) {
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [copying, setCopying] = useState(false)

  if (!project) {
    return (
      <main style={{ flex: 1, display: 'grid', placeItems: 'center', color: 'var(--color-muted)' }}>
        <div style={{ textAlign: 'center' }}>
          <FolderOpen size={28} color="var(--color-subtle)" />
          <div style={{ marginTop: 10, fontSize: 13.5 }}>
            Select or create a project to see its architectures.
          </div>
          <div style={{ display: 'inline-block', marginTop: 14 }}>
            <SecondaryButton onClick={onOpenSampleProject}>
              <Workflow size={14} /> Open the sample project
            </SecondaryButton>
          </div>
        </div>
      </main>
    )
  }

  const other: Place = project.place === 'account' ? 'browser' : 'account'
  const copy = () => {
    setCopying(true)
    void onCopyTo(project, other).finally(() => setCopying(false))
  }

  return (
    <main style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '20px 24px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <h1 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{project.name}</h1>
        {architectures.length >= 2 && (
          <SecondaryButton onClick={() => onOpenProject(project.id)} title="See how these architectures work together">
            <Workflow size={14} /> Open project
          </SecondaryButton>
        )}
        <div style={{ flex: 1 }} />
        <SecondaryButton onClick={onOpenTemplates}>
          <LayoutTemplate size={14} /> Templates
        </SecondaryButton>
        <SecondaryButton onClick={onOpenChallenges}>
          <Target size={14} /> Challenges
        </SecondaryButton>
        <SecondaryButton onClick={onLoadSample}>
          <Sparkles size={14} /> Load sample
        </SecondaryButton>
        <SecondaryButton onClick={onImportClick}>
          <Upload size={14} /> Import JSON
        </SecondaryButton>
        <SecondaryButton onClick={onImportMermaid}>
          <FileCode size={14} /> Import Mermaid
        </SecondaryButton>
        <PrimaryButton onClick={() => setCreating(true)}>
          <Plus size={14} /> New Architecture
        </PrimaryButton>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 14px', marginBottom: 18, fontSize: 12.5, color: 'var(--color-muted)' }}>
        {signedIn && <span data-testid="project-place">{project.place === 'account' ? 'Kept in your account' : 'Kept in this browser only'}</span>}
        {signedIn && <button type="button" disabled={copying} onClick={copy} style={textButton}>{copying ? 'Copying…' : other === 'account' ? 'Copy to my account' : 'Copy to this browser'}</button>}
        <button type="button" onClick={() => onDeleteProject(project)} style={{ ...textButton, color: 'var(--color-muted)' }}>Delete project…</button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
          gap: 14,
        }}
      >
        {creating && (
          <div style={cardStyle}>
            <FileJson size={18} color="var(--color-accent)" />
            <InlineEdit
              initial=""
              placeholder="Architecture name"
              onCommit={(name) => {
                setCreating(false)
                if (name) onCreate(name)
              }}
              onCancel={() => setCreating(false)}
            />
          </div>
        )}

        {architectures.length === 0 && !creating && (
          <div
            style={{
              gridColumn: '1 / -1',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 12,
              padding: '28px 22px',
              borderRadius: 11,
              border: '1px dashed var(--color-line)',
              color: 'var(--color-subtle)',
              fontSize: 13,
            }}
          >
            <span>No architectures yet. Start from a template or the sample, create a blank one, or import JSON.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <PrimaryButton onClick={onOpenTemplates} small>
                <LayoutTemplate size={14} /> Browse templates
              </PrimaryButton>
              <PrimaryButton onClick={onLoadSample} small>
                <Sparkles size={14} /> Load sample architecture
              </PrimaryButton>
            </div>
          </div>
        )}

        {architectures.map((a) => (
          <div key={a.id} style={cardStyle}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileJson size={18} color="var(--color-accent)" />
              {editingId === a.id ? (
                <InlineEdit
                  initial={a.name}
                  onCommit={(name) => {
                    if (name && name !== a.name) onRename(a.id, name)
                    setEditingId(null)
                  }}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <span style={{ fontSize: 14, fontWeight: 600 }}>{a.name}</span>
              )}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--color-subtle)' }}>
              {a.aal.components.length} component{a.aal.components.length === 1 ? '' : 's'} ·{' '}
              {a.aal.connections.length} connection{a.aal.connections.length === 1 ? '' : 's'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--color-subtle)' }}>
              Updated {formatDate(a.updatedAt)}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 10 }}>
              <PrimaryButton onClick={() => onOpen(a.id)} small>
                Open
              </PrimaryButton>
              <IconButton title="Rename" onClick={() => setEditingId(a.id)}>
                <Pencil size={14} />
              </IconButton>
              <IconButton
                title="Delete"
                danger
                onClick={() => {
                  if (confirm(`Delete "${a.name}"? This cannot be undone.`)) onDelete(a.id)
                }}
              >
                <Trash2 size={14} />
              </IconButton>
            </div>
          </div>
        ))}
      </div>
    </main>
  )
}

/* --------------------------------- Shared UI -------------------------------- */

function InlineEdit({
  initial,
  placeholder,
  onCommit,
  onCancel,
}: {
  initial: string
  placeholder?: string
  onCommit: (name: string) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState(initial)
  const done = useRef(false)
  const commit = () => {
    if (done.current) return
    done.current = true
    onCommit(value.trim())
  }
  const cancel = () => {
    if (done.current) return
    done.current = true
    onCancel()
  }
  return (
    <input
      autoFocus
      value={value}
      placeholder={placeholder}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit()
        if (e.key === 'Escape') cancel()
      }}
      onBlur={commit}
      style={inputStyle}
    />
  )
}

function IconButton({
  children,
  title,
  onClick,
  danger,
}: {
  children: React.ReactNode
  title: string
  onClick: (e: React.MouseEvent) => void
  danger?: boolean
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 26,
        height: 26,
        borderRadius: 6,
        border: '1px solid transparent',
        background: 'transparent',
        color: danger ? '#f87171' : 'var(--color-muted)',
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  )
}

function PrimaryButton({
  children,
  onClick,
  small,
}: {
  children: React.ReactNode
  onClick: () => void
  small?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: small ? '6px 14px' : '8px 14px',
        borderRadius: 8,
        border: '1px solid var(--color-line)',
        background: 'var(--color-accent)',
        color: 'var(--color-accent-foreground)',
        fontSize: 12.5,
        fontWeight: 600,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  )
}

function SecondaryButton({ children, onClick, title }: { children: React.ReactNode; onClick: () => void; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '8px 14px',
        borderRadius: 8,
        border: '1px solid var(--color-line)',
        background: 'var(--color-surface)',
        color: 'var(--color-foreground)',
        fontSize: 12.5,
        fontWeight: 600,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  )
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '7px 9px',
  borderRadius: 7,
  border: '1px solid var(--color-accent)',
  background: 'var(--color-surface)',
  color: 'var(--color-foreground)',
  fontSize: 13,
  fontFamily: 'var(--font-sans)',
  outline: 'none',
  boxSizing: 'border-box',
}

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  minHeight: 128,
  padding: 14,
  borderRadius: 11,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
    ', ' +
    d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}
