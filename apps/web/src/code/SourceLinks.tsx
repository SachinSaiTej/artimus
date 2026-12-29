/**
 * Line numbers that open the file in VS Code. The browser does not know where the
 * code lies on this computer, so the first click asks for the folder.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { readSourceFolders, saveSourceFolder } from '../persistence/source-folders'
import { cleanFolder, editorLink, suggestFolder } from './source-path'

interface SourceLinks {
  /** The design whose files are meant when a line does not say. */
  architecture: string
  folderOf: (architecture: string) => string | undefined
  /** Ask for the folder; then open the file, if one is given. */
  ask: (architecture: string, file?: string, line?: number) => void
}

const Context = createContext<SourceLinks | null>(null)
export const useSourceLinks = (): SourceLinks | null => useContext(Context)

export function SourceLinksProvider({ architecture, nameOf, children }: { architecture: string; nameOf: (architecture: string) => string; children: React.ReactNode }) {
  const [folders, setFolders] = useState(readSourceFolders)
  const [asking, setAsking] = useState<{ architecture: string; file?: string; line?: number } | null>(null)
  const [unsaved, setUnsaved] = useState(false)
  const ask = useCallback((id: string, file?: string, line?: number) => setAsking({ architecture: id, file, line }), [])
  const links = useMemo<SourceLinks>(() => ({ architecture, folderOf: (id) => folders[id]?.folder, ask }), [architecture, folders, ask])
  const save = (folder: string): void => {
    const { architecture: id, file, line } = asking!
    setUnsaved(!saveSourceFolder(id, folder, nameOf(id)))
    setFolders((known) => ({ ...known, [id]: { folder, name: nameOf(id) } }))
    setAsking(null)
    const link = file && editorLink(folder, file, line)
    if (link) window.location.assign(link)
  }
  return (
    <Context.Provider value={links}>
      {children}
      {asking && <FolderDialog name={nameOf(asking.architecture)} file={asking.file} initial={folders[asking.architecture]?.folder ?? suggestFolder(folders, nameOf(asking.architecture))} onSave={save} onClose={() => setAsking(null)} />}
      {unsaved && (
        <div role="alert" style={{ position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 120, padding: '8px 14px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-elevated)', color: '#fbbf24', fontSize: 12.5 }}>
          Your browser did not store the folder, so it is only known until you reload.
        </div>
      )}
    </Context.Provider>
  )
}

function FolderDialog({ name, file, initial, onSave, onClose }: { name: string; file?: string; initial: string; onSave: (folder: string) => void; onClose: () => void }) {
  const [text, setText] = useState(initial)
  const [refused, setRefused] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const folder = cleanFolder(text)
    if (folder) onSave(folder)
    else setRefused(true)
  }
  return (
    <dialog
      ref={ref}
      aria-label={`Folder of ${name}`}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      // The views below close on Escape too.
      onKeyDown={(e) => e.stopPropagation()}
      style={{ width: 440, margin: 'auto', padding: 20, borderRadius: 12, border: '1px solid var(--color-line-strong)', background: 'var(--color-elevated)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 13, lineHeight: 1.5 }}
    >
      <form onSubmit={submit}>
        <h2 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 700 }}>Where is the code of {name}?</h2>
        <p style={{ margin: '0 0 12px', color: 'var(--color-muted)' }}>
          The folder you ran <code style={{ fontFamily: 'var(--font-mono)' }}>npm run ingest</code> on{file ? <>. It contains <code style={{ fontFamily: 'var(--font-mono)', overflowWrap: 'anywhere' }}>{file}</code></> : null}. It stays in this browser and is never part of an export or a link.
        </p>
        <input
          autoFocus
          aria-label="Full path of the folder"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setRefused(false)
          }}
          placeholder="/Users/you/projects/order-service"
          spellCheck={false}
          style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-background)', color: 'var(--color-foreground)', fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
        />
        {refused && <p role="alert" style={{ margin: '6px 0 0', color: '#f87171' }}>Enter the full path, starting with / or a drive letter. “~” does not work here.</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button type="button" onClick={onClose} style={button}>Cancel</button>
          <button type="submit" style={{ ...button, borderColor: 'transparent', background: 'var(--color-accent)', color: 'var(--color-accent-foreground)' }}>{file ? 'Save and open' : 'Save'}</button>
        </div>
      </form>
    </dialog>
  )
}

const button: React.CSSProperties = { padding: '7px 13px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }

/** Java paths are long; the file name is what people look for, the full path is in the tooltip. */
export function SourceLine({ file, line, within, architecture }: { file: string; line?: number; within?: string; architecture?: string }) {
  const links = useSourceLinks()
  const text = `${file.split('/').pop()}${line ? `:${line}` : ''}${within ? ` · ${within}` : ''}`
  const style: React.CSSProperties = { display: 'block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: 0, border: 'none', background: 'transparent', fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--color-subtle)', textAlign: 'left' }
  const title = within ? `${file} · ${within}` : file
  if (!links) return <span title={title} style={style}>{text}</span>
  const id = architecture ?? links.architecture
  const folder = links.folderOf(id)
  const href = folder && editorLink(folder, file, line)
  if (folder && !href) return <span title={title} style={style}>{text}</span>
  const linked = { ...style, textDecoration: 'underline', textDecorationColor: 'var(--color-line-strong)', textUnderlineOffset: 3, cursor: 'pointer' }
  return href ? (
    <a href={href} title={`Open ${title} in VS Code`} style={linked}>{text}</a>
  ) : (
    <button type="button" title={`Open ${title} in VS Code`} onClick={() => links.ask(id, file, line)} style={linked}>{text}</button>
  )
}
