/**
 * M2 minimal test UI (dev-only, isolated like the editor spike). Drives the real
 * IndexedDbRepository so persistence can be click-tested: projects, architectures,
 * save/reload (survives a page refresh), snapshots/restore, and AAL import/export.
 * The polished workspace UI is M3; this is throwaway verification scaffolding.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  IndexedDbRepository,
  exportArchitectureJson,
  parseAalText,
  type Architecture,
  type ArchitectureVersion,
  type Project,
} from '@/persistence'
import type { ValidationIssue } from '@artimus/aal-spec'

const repo = new IndexedDbRepository('artimus')

const c = {
  bg: '#0b0e14',
  panel: '#0f131b',
  border: '#1f2633',
  text: '#e5e7eb',
  dim: '#8b93a1',
  accent: '#6366f1',
  good: '#34d399',
  bad: '#f87171',
  warn: '#fbbf24',
  tile: '#141925',
}

const inputStyle: React.CSSProperties = {
  background: c.tile,
  border: `1px solid ${c.border}`,
  borderRadius: 6,
  color: c.text,
  padding: '6px 8px',
  fontSize: 12.5,
  width: '100%',
  boxSizing: 'border-box',
}

function btn(variant: 'solid' | 'ghost' | 'danger' = 'ghost'): React.CSSProperties {
  const base: React.CSSProperties = {
    borderRadius: 6,
    padding: '5px 10px',
    fontSize: 12,
    cursor: 'pointer',
    border: `1px solid ${c.border}`,
    background: 'transparent',
    color: c.text,
  }
  if (variant === 'solid') return { ...base, background: c.accent, border: 'none', color: '#fff' }
  if (variant === 'danger') return { ...base, color: c.bad, borderColor: '#3a2330' }
  return base
}

export function PersistenceDemo() {
  const [projects, setProjects] = useState<Project[]>([])
  const [includeArchived, setIncludeArchived] = useState(false)
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null)
  const [architectures, setArchitectures] = useState<Architecture[]>([])
  const [selectedArchId, setSelectedArchId] = useState<string | null>(null)
  const [versions, setVersions] = useState<ArchitectureVersion[]>([])

  const [newProjectName, setNewProjectName] = useState('')
  const [newArchName, setNewArchName] = useState('')
  const [projectNameDraft, setProjectNameDraft] = useState('')
  const [archNameDraft, setArchNameDraft] = useState('')
  const [snapshotLabel, setSnapshotLabel] = useState('')
  const [draft, setDraft] = useState('')
  const [issues, setIssues] = useState<ValidationIssue[]>([])
  const [status, setStatus] = useState('Ready.')

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  )

  const run = useCallback(async (label: string, fn: () => Promise<void>) => {
    try {
      await fn()
      setStatus(`${label} · ${new Date().toLocaleTimeString()}`)
    } catch (error) {
      setStatus(`Error: ${(error as Error).message}`)
    }
  }, [])

  const refreshProjects = useCallback(async () => {
    setProjects(await repo.listProjects({ includeArchived }))
  }, [includeArchived])

  useEffect(() => {
    void refreshProjects()
  }, [refreshProjects])

  useEffect(() => {
    if (!selectedProjectId) {
      setArchitectures([])
      return
    }
    void repo.listArchitectures(selectedProjectId).then(setArchitectures)
  }, [selectedProjectId])

  useEffect(() => {
    if (!selectedArchId) {
      setDraft('')
      setVersions([])
      setArchNameDraft('')
      return
    }
    void (async () => {
      const arch = await repo.getArchitecture(selectedArchId)
      if (arch) {
        setDraft(exportArchitectureJson(arch.aal))
        setArchNameDraft(arch.name)
      }
      setVersions(await repo.listVersions(selectedArchId))
    })()
  }, [selectedArchId])

  const reloadArchitectures = async () => {
    if (selectedProjectId) setArchitectures(await repo.listArchitectures(selectedProjectId))
  }

  // --- project actions ---
  const addProject = () =>
    run('Project created', async () => {
      const name = newProjectName.trim()
      if (!name) return
      const p = await repo.createProject({ name })
      setNewProjectName('')
      await refreshProjects()
      setSelectedProjectId(p.id)
      setProjectNameDraft(p.name)
      setSelectedArchId(null)
    })

  const renameProjectAction = () =>
    run('Project renamed', async () => {
      if (!selectedProjectId) return
      await repo.renameProject(selectedProjectId, projectNameDraft.trim() || 'Untitled')
      await refreshProjects()
    })

  const duplicateProjectAction = () =>
    run('Project duplicated', async () => {
      if (!selectedProjectId) return
      await repo.duplicateProject(selectedProjectId)
      await refreshProjects()
    })

  const toggleArchiveAction = () =>
    run('Project archive toggled', async () => {
      if (!selectedProject) return
      await repo.setProjectArchived(selectedProject.id, !selectedProject.archived)
      await refreshProjects()
    })

  // --- architecture actions ---
  const addArchitecture = () =>
    run('Architecture created', async () => {
      if (!selectedProjectId) return
      const name = newArchName.trim()
      if (!name) return
      const arch = await repo.createArchitecture({ projectId: selectedProjectId, name })
      setNewArchName('')
      await reloadArchitectures()
      setSelectedArchId(arch.id)
    })

  const renameArchitectureAction = () =>
    run('Architecture renamed', async () => {
      if (!selectedArchId) return
      await repo.renameArchitecture(selectedArchId, archNameDraft.trim() || 'Untitled')
      await reloadArchitectures()
    })

  const deleteArchitectureAction = () =>
    run('Architecture deleted', async () => {
      if (!selectedArchId) return
      await repo.deleteArchitecture(selectedArchId)
      setSelectedArchId(null)
      await reloadArchitectures()
    })

  // --- document actions ---
  const saveDocument = () =>
    run('Saved', async () => {
      if (!selectedArchId) return
      const result = parseAalText(draft)
      if (!result.ok) {
        setIssues([...result.errors, ...result.warnings])
        throw new Error(`${result.errors.length} validation error(s) — not saved`)
      }
      await repo.saveArchitecture(selectedArchId, result.aal)
      setIssues(result.warnings)
      await reloadArchitectures()
    })

  const reloadDocument = () =>
    run('Reloaded from store', async () => {
      if (!selectedArchId) return
      const arch = await repo.getArchitecture(selectedArchId)
      if (arch) setDraft(exportArchitectureJson(arch.aal))
      setIssues([])
    })

  const snapshot = () =>
    run('Snapshot created', async () => {
      if (!selectedArchId) return
      await repo.createVersion(selectedArchId, snapshotLabel.trim() || `snapshot ${new Date().toLocaleTimeString()}`)
      setSnapshotLabel('')
      setVersions(await repo.listVersions(selectedArchId))
    })

  const restore = (versionId: string) =>
    run('Version restored', async () => {
      const arch = await repo.restoreVersion(versionId)
      setDraft(exportArchitectureJson(arch.aal))
      setIssues([])
      await reloadArchitectures()
    })

  const importAsNew = () =>
    run('Imported as new architecture', async () => {
      if (!selectedProjectId) return
      const result = parseAalText(draft)
      if (!result.ok) {
        setIssues([...result.errors, ...result.warnings])
        throw new Error(`${result.errors.length} validation error(s) — not imported`)
      }
      const arch = await repo.createArchitecture({
        projectId: selectedProjectId,
        name: result.aal.system.name || 'Imported',
        aal: result.aal,
      })
      setIssues(result.warnings)
      await reloadArchitectures()
      setSelectedArchId(arch.id)
    })

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'grid',
        gridTemplateColumns: '260px 240px 1fr',
        gridTemplateRows: '46px 1fr 30px',
        background: c.bg,
        color: c.text,
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
      }}
    >
      {/* header */}
      <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 12, padding: '0 16px', borderBottom: `1px solid ${c.border}`, background: c.panel }}>
        <strong style={{ fontSize: 13 }}>Artimus · Persistence test harness</strong>
        <span style={{ fontSize: 11.5, color: c.dim }}>IndexedDB (local-first) · reload the page to prove data survives</span>
      </div>

      {/* projects column */}
      <div style={{ borderRight: `1px solid ${c.border}`, background: c.panel, overflow: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Label>Projects</Label>
        <Row>
          <input style={inputStyle} placeholder="New project name" value={newProjectName} onChange={(e) => setNewProjectName(e.target.value)} />
          <button style={btn('solid')} onClick={addProject}>Add</button>
        </Row>
        <label style={{ fontSize: 11.5, color: c.dim, display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} /> show archived
        </label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {projects.map((p) => (
            <button
              key={p.id}
              onClick={() => { setSelectedProjectId(p.id); setProjectNameDraft(p.name); setSelectedArchId(null) }}
              style={{ ...listItem(p.id === selectedProjectId), opacity: p.archived ? 0.55 : 1 }}
            >
              {p.name}{p.archived ? ' · archived' : ''}
            </button>
          ))}
          {projects.length === 0 && <Empty>No projects yet.</Empty>}
        </div>
        {selectedProject && (
          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 10, borderTop: `1px solid ${c.border}` }}>
            <input style={inputStyle} value={projectNameDraft} onChange={(e) => setProjectNameDraft(e.target.value)} />
            <Row>
              <button style={btn()} onClick={renameProjectAction}>Rename</button>
              <button style={btn()} onClick={duplicateProjectAction}>Duplicate</button>
            </Row>
            <button style={btn()} onClick={toggleArchiveAction}>{selectedProject.archived ? 'Unarchive' : 'Archive'}</button>
          </div>
        )}
      </div>

      {/* architectures column */}
      <div style={{ borderRight: `1px solid ${c.border}`, background: c.panel, overflow: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Label>Architectures</Label>
        {!selectedProjectId && <Empty>Select a project.</Empty>}
        {selectedProjectId && (
          <>
            <Row>
              <input style={inputStyle} placeholder="New architecture" value={newArchName} onChange={(e) => setNewArchName(e.target.value)} />
              <button style={btn('solid')} onClick={addArchitecture}>Add</button>
            </Row>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {architectures.map((a) => (
                <button key={a.id} onClick={() => setSelectedArchId(a.id)} style={listItem(a.id === selectedArchId)}>
                  {a.name}
                </button>
              ))}
              {architectures.length === 0 && <Empty>No architectures yet.</Empty>}
            </div>
            {selectedArchId && (
              <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 10, borderTop: `1px solid ${c.border}` }}>
                <input style={inputStyle} value={archNameDraft} onChange={(e) => setArchNameDraft(e.target.value)} />
                <Row>
                  <button style={btn()} onClick={renameArchitectureAction}>Rename</button>
                  <button style={btn('danger')} onClick={deleteArchitectureAction}>Delete</button>
                </Row>
              </div>
            )}
          </>
        )}
      </div>

      {/* editor column */}
      <div style={{ overflow: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {!selectedArchId && <Empty>Select an architecture to edit its AAL document.</Empty>}
        {selectedArchId && (
          <>
            <Row>
              <button style={btn('solid')} onClick={saveDocument}>Save</button>
              <button style={btn()} onClick={reloadDocument}>Reload from store</button>
              <button style={btn()} onClick={importAsNew}>Import JSON → new architecture</button>
            </Row>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              style={{ ...inputStyle, minHeight: 280, fontFamily: 'ui-monospace, SFMono-Regular, monospace', lineHeight: 1.5, resize: 'vertical' }}
            />
            {issues.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {issues.map((i, idx) => (
                  <div key={idx} style={{ fontSize: 12, color: i.severity === 'error' ? c.bad : c.warn }}>
                    [{i.severity}] {i.code}: {i.message}
                  </div>
                ))}
              </div>
            )}
            <Row>
              <input style={inputStyle} placeholder="Snapshot label" value={snapshotLabel} onChange={(e) => setSnapshotLabel(e.target.value)} />
              <button style={btn()} onClick={snapshot}>Snapshot</button>
            </Row>
            <Label>Versions</Label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {versions.map((v) => (
                <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, background: c.tile, border: `1px solid ${c.border}`, borderRadius: 6, padding: '6px 8px' }}>
                  <span>{v.label} <span style={{ color: c.dim }}>· {new Date(v.createdAt).toLocaleString()}</span></span>
                  <button style={btn()} onClick={() => restore(v.id)}>Restore</button>
                </div>
              ))}
              {versions.length === 0 && <Empty>No snapshots yet.</Empty>}
            </div>
          </>
        )}
      </div>

      {/* status bar */}
      <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', padding: '0 16px', borderTop: `1px solid ${c.border}`, background: c.panel, fontSize: 11.5, color: status.startsWith('Error') ? c.bad : c.dim }}>
        {status}
      </div>
    </div>
  )
}

function listItem(active: boolean): React.CSSProperties {
  return {
    textAlign: 'left',
    borderRadius: 6,
    padding: '7px 9px',
    fontSize: 12.5,
    cursor: 'pointer',
    border: `1px solid ${active ? c.accent : c.border}`,
    background: active ? '#1b2030' : c.tile,
    color: c.text,
  }
}

function Label({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, color: c.dim }}>{children}</div>
}
function Row({ children }: { children: React.ReactNode }) {
  return <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>{children}</div>
}
function Empty({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 12, color: c.dim }}>{children}</div>
}
