/** Editor top bar: breadcrumb back to dashboard + architecture identity + save state. */
import {
  Save,
  ChevronLeft,
  Boxes,
  CircleAlert,
  AlertTriangle,
  CheckCircle2,
  Undo2,
  Redo2,
  Pencil,
  Activity,
  History,
  Clock,
  Route,
  Copy,
  Eye,
  Workflow,
  Braces,
} from 'lucide-react'
import type { AalDocument } from '@artimus/aal-spec'
import { CommandButton } from '../commands/CommandPalette'
import { ShareMenu } from '../share/ShareMenu'
import { ExportMenu, type ExportFormat } from './ExportMenu'
import type { FlowView } from './ApisPanel'

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'
export type EditorMode = 'edit' | 'simulate'

const STATUS_LABEL: Record<SaveState, string> = {
  idle: 'Up to date',
  dirty: 'Unsaved changes',
  saving: 'Saving…',
  saved: 'Saved',
  error: 'Save failed',
}

const STATUS_COLOR: Record<SaveState, string> = {
  idle: 'var(--color-subtle)',
  dirty: '#fbbf24',
  saving: 'var(--color-muted)',
  saved: '#34d399',
  error: '#f87171',
}

/** Long names give way before the buttons do. */
const oneLine: React.CSSProperties = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

export function EditorTopBar({
  archName,
  systemName,
  saveState,
  errorCount,
  warningCount,
  canUndo,
  canRedo,
  mode,
  onModeChange,
  onUndo,
  onRedo,
  onSave,
  onBack,
  onOpenProject,
  snapshotsOpen,
  onToggleSnapshots,
  textOpen,
  onToggleText,
  flowCounts,
  flowView,
  onToggleFlows,
  onExport,
  exporting,
  getDocument,
  onSaveCopy,
}: {
  archName: string
  systemName: string
  saveState: SaveState
  errorCount: number
  warningCount: number
  canUndo: boolean
  canRedo: boolean
  mode: EditorMode
  onModeChange: (mode: EditorMode) => void
  onUndo: () => void
  onRedo: () => void
  onSave: () => void
  onBack: () => void
  /** Set when the project has other architectures to show together. */
  onOpenProject?: () => void
  snapshotsOpen: boolean
  onToggleSnapshots: () => void
  /** The AAL text beside the diagram. */
  textOpen?: boolean
  onToggleText?: () => void
  flowCounts: Record<FlowView, number>
  /** The open list, if any. */
  flowView: FlowView | null
  onToggleFlows: (view: FlowView) => void
  /** Export the current (including unsaved) document. Absent → disabled. */
  onExport?: (format: ExportFormat) => void
  exporting?: boolean
  /** The design as shown, for a share link. Absent → no Share button. */
  getDocument?: () => AalDocument | null
  /** Set for a shared design, which is read-only. */
  onSaveCopy?: () => void
}) {
  const readOnly = onSaveCopy !== undefined
  const canSave = saveState === 'dirty' || saveState === 'error'
  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        height: 52,
        flexShrink: 0,
        padding: '0 14px',
        borderBottom: '1px solid var(--color-line)',
        background: 'var(--color-background)',
      }}
    >
      <button
        type="button"
        onClick={onBack}
        title="Back to all projects"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: '6px 10px 6px 7px',
          borderRadius: 8,
          border: '1px solid var(--color-line)',
          background: 'var(--color-surface)',
          color: 'var(--color-muted)',
          fontSize: 12.5,
          cursor: 'pointer',
        }}
      >
        <ChevronLeft size={15} />
        Projects
      </button>
      {onOpenProject && (
        <HistoryButton title="Open the whole project" disabled={false} onClick={onOpenProject}>
          <Workflow size={15} />
        </HistoryButton>
      )}

      <Boxes size={16} color="var(--color-accent)" />
      <span title={archName} style={{ ...oneLine, fontSize: 14, fontWeight: 600, color: 'var(--color-foreground)' }}>
        {archName}
      </span>
      {systemName && (
        <span title={systemName} style={{ ...oneLine, flexShrink: 4, fontSize: 12, color: 'var(--color-subtle)' }}>· {systemName}</span>
      )}

      <div style={{ flex: 1 }} />

      <CommandButton />
      <ModeToggle mode={mode} onModeChange={onModeChange} readOnly={readOnly} />

      {!readOnly && (
      <div style={{ display: 'flex', gap: 2 }}>
        <HistoryButton title="Undo (⌘Z)" disabled={!canUndo} onClick={onUndo}>
          <Undo2 size={15} />
        </HistoryButton>
        <HistoryButton title="Redo (⇧⌘Z)" disabled={!canRedo} onClick={onRedo}>
          <Redo2 size={15} />
        </HistoryButton>
      </div>
      )}

      <ValidationBadge errorCount={errorCount} warningCount={warningCount} />

      {/* Only for designs read from source code: a hand-drawn design has neither. */}
      {(flowCounts.apis > 0 || flowView === 'apis') && <FlowsButton view="apis" count={flowCounts.apis} open={flowView === 'apis'} onToggle={onToggleFlows} />}
      {(flowCounts.jobs > 0 || flowView === 'jobs') && <FlowsButton view="jobs" count={flowCounts.jobs} open={flowView === 'jobs'} onToggle={onToggleFlows} />}

      {onToggleText && (
        <button type="button" onClick={onToggleText} aria-pressed={textOpen} aria-label="AAL text" title="Show the design as AAL text" style={{ display: 'grid', placeItems: 'center', width: 30, height: 30, flexShrink: 0, borderRadius: 7, border: '1px solid var(--color-line)', background: textOpen ? 'var(--color-accent-muted)' : 'var(--color-surface)', color: textOpen ? 'var(--color-accent)' : 'var(--color-muted)', cursor: 'pointer' }}>
          <Braces size={15} />
        </button>
      )}
      {!readOnly && (
      <button
        type="button"
        onClick={onToggleSnapshots}
        title="Snapshots (version history)"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px 11px',
          borderRadius: 8,
          border: '1px solid var(--color-line)',
          background: snapshotsOpen ? 'var(--color-accent-muted)' : 'var(--color-surface)',
          color: snapshotsOpen ? 'var(--color-accent)' : 'var(--color-muted)',
          fontSize: 12.5,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <History size={15} />
        Snapshots
      </button>
      )}

      {!readOnly && getDocument && <ShareMenu getDocument={getDocument} />}
      <ExportMenu onExport={onExport} busy={exporting} />

      {readOnly ? (
        <button
          type="button"
          onClick={onSaveCopy}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            padding: '7px 14px',
            borderRadius: 8,
            border: '1px solid var(--color-line)',
            background: 'var(--color-accent)',
            color: 'var(--color-accent-foreground)',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <Copy size={15} />
          Save a copy
        </button>
      ) : (
        <>
      <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12 }}>
        <span
          style={{ width: 7, height: 7, borderRadius: '50%', background: STATUS_COLOR[saveState] }}
        />
        <span style={{ color: STATUS_COLOR[saveState], whiteSpace: 'nowrap' }}>{STATUS_LABEL[saveState]}</span>
      </span>

      <button
        type="button"
        onClick={onSave}
        disabled={!canSave}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '7px 14px',
          borderRadius: 8,
          border: '1px solid var(--color-line)',
          background: canSave ? 'var(--color-accent)' : 'var(--color-surface)',
          color: canSave ? 'var(--color-accent-foreground)' : 'var(--color-subtle)',
          fontSize: 12.5,
          fontWeight: 600,
          cursor: canSave ? 'pointer' : 'default',
        }}
      >
        <Save size={15} />
        Save
      </button>
        </>
      )}
    </header>
  )
}

function ModeToggle({
  mode,
  onModeChange,
  readOnly,
}: {
  mode: EditorMode
  onModeChange: (mode: EditorMode) => void
  readOnly: boolean
}) {
  const seg = (m: EditorMode, label: string, Icon: typeof Pencil) => {
    const active = mode === m
    return (
      <button
        type="button"
        onClick={() => onModeChange(m)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px 12px',
          borderRadius: 7,
          border: 'none',
          background: active ? 'var(--color-accent)' : 'transparent',
          color: active ? 'var(--color-accent-foreground)' : 'var(--color-muted)',
          fontSize: 12.5,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <Icon size={14} />
        {label}
      </button>
    )
  }
  return (
    <div
      style={{
        display: 'flex',
        gap: 2,
        padding: 2,
        borderRadius: 9,
        border: '1px solid var(--color-line)',
        background: 'var(--color-surface)',
      }}
    >
      {readOnly ? seg('edit', 'View', Eye) : seg('edit', 'Edit', Pencil)}
      {seg('simulate', 'Simulate', Activity)}
    </div>
  )
}

function HistoryButton({
  children,
  title,
  disabled,
  onClick,
}: {
  children: React.ReactNode
  title: string
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 30,
        height: 30,
        borderRadius: 7,
        border: '1px solid var(--color-line)',
        background: 'var(--color-surface)',
        color: disabled ? 'var(--color-subtle)' : 'var(--color-muted)',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {children}
    </button>
  )
}

function ValidationBadge({
  errorCount,
  warningCount,
}: {
  errorCount: number
  warningCount: number
}) {
  const style: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '5px 9px',
    borderRadius: 7,
    border: '1px solid var(--color-line)',
    background: 'var(--color-surface)',
    fontSize: 12,
  }
  if (errorCount > 0) {
    return (
      <span style={{ ...style, color: '#f87171' }}>
        <CircleAlert size={14} /> {errorCount} {errorCount === 1 ? 'error' : 'errors'}
        {warningCount > 0 && (
          <span style={{ color: '#fbbf24', marginLeft: 4 }}>· {warningCount}⚠</span>
        )}
      </span>
    )
  }
  if (warningCount > 0) {
    return (
      <span style={{ ...style, color: '#fbbf24' }}>
        <AlertTriangle size={14} /> {warningCount} {warningCount === 1 ? 'warning' : 'warnings'}
      </span>
    )
  }
  return (
    <span style={{ ...style, color: '#34d399' }}>
      <CheckCircle2 size={14} /> Valid
    </span>
  )
}

function FlowsButton({ view, count, open, onToggle }: { view: FlowView; count: number; open: boolean; onToggle: (view: FlowView) => void }) {
  return (
    <button
      type="button"
      onClick={() => onToggle(view)}
      aria-pressed={open}
      title={view === 'jobs' ? 'Scheduled jobs found in the source code: when each runs, what it does, and its queries' : 'APIs found in the source code, and the path each one takes'}
      style={{
        display: 'flex',
        whiteSpace: 'nowrap',
        alignItems: 'center',
        gap: 6,
        padding: '6px 11px',
        borderRadius: 8,
        border: '1px solid var(--color-line)',
        background: open ? 'var(--color-accent-muted)' : 'var(--color-surface)',
        color: open ? 'var(--color-accent)' : 'var(--color-muted)',
        fontSize: 12.5,
        fontWeight: 600,
        cursor: 'pointer',
      }}
    >
      {view === 'jobs' ? <Clock size={15} /> : <Route size={15} />}
      {view === 'jobs' ? 'Jobs' : 'APIs'}{count > 0 ? ` ${count}` : ''}
    </button>
  )
}
