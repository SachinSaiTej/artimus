/** Bottom left of the projects page: signing in, or the account and its settings. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { LogIn, UserRound, X } from 'lucide-react'
import { useAccount } from './account-context'
import { repository } from '../app/repository'
import { downloadTextFile } from '../editor/download'
import { backupFileName, writeBackup } from '../persistence/backup'
import { signInUrl, takeSignInResult, type SignInResult, type User } from './api'

const PROBLEMS: Record<Exclude<SignInResult, 'ok'>, string> = {
  cancelled: 'You were not signed in, because it was cancelled.',
  expired: 'You were not signed in, because it took too long or was started in another browser. Please try again.',
  failed: 'You were not signed in, because something went wrong. Please try again.',
}

// Read once, when the app starts: React may set a component up twice.
const signInResult = takeSignInResult()

export function AccountButton() {
  const { user, providers } = useAccount()
  const [open, setOpen] = useState(false)
  const [problem, setProblem] = useState(signInResult === null || signInResult === 'ok' ? null : PROBLEMS[signInResult])
  if (!user && providers.length === 0) return null

  return (
    <>
      {problem && !user && (
        <div role="alert" style={{ position: 'relative', margin: '6px 0', padding: '9px 30px 9px 11px', borderRadius: 9, border: '1px solid #f87171', fontSize: 12, lineHeight: 1.5 }}>
          {problem}
          <button type="button" aria-label="Close the message" onClick={() => setProblem(null)} style={{ ...bare, position: 'absolute', top: 7, right: 7 }}><X size={13} /></button>
        </div>
      )}
      <button type="button" className="dash-row" aria-haspopup="dialog" onClick={() => setOpen(true)} style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', padding: '8px 9px', borderRadius: 8, border: 0, background: 'transparent', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 13, fontWeight: 600, textAlign: 'left', cursor: 'pointer' }}>
        {user ? <Photo user={user} size={18} /> : <LogIn size={16} color="var(--color-muted)" />}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user ? user.name : 'Sign in'}</span>
      </button>
      {open && (user ? <Settings user={user} onClose={() => setOpen(false)} /> : <SignIn onClose={() => setOpen(false)} />)}
    </>
  )
}

function SignIn({ onClose }: { onClose: () => void }) {
  const { providers } = useAccount()
  return (
    <Dialog title="Sign in" onClose={onClose}>
      <p style={text}>An account is optional. It keeps the projects you choose, and the live examples you have finished, on every computer.</p>
      <p style={text}>Your designs stay in this browser until you copy them to the account.</p>
      <div style={{ display: 'grid', gap: 8, marginTop: 16 }}>
        {providers.map((p) => (
          <a key={p.id} href={signInUrl(p.id)} style={{ ...button, textAlign: 'center', textDecoration: 'none' }}>Continue with {p.label}</a>
        ))}
      </div>
      <p style={{ ...text, fontSize: 12 }}>Artimus gets your name and photo, not your email address or your repositories. Google and GitHub make two separate accounts.</p>
    </Dialog>
  )
}

function Settings({ user, onClose }: { user: User; onClose: () => void }) {
  const { providers, signOut, deleteAccount } = useAccount()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const provider = providers.find((p) => p.id === user.provider)?.label

  const downloadAccount = async () => {
    const workspace = await repository.readWorkspace('account')
    downloadTextFile(backupFileName(new Date(), 'account'), writeBackup(workspace, undefined, { account: { name: user.name, provider: user.provider, photo: user.avatarUrl, ...user.learning } }))
  }

  const run = (action: () => Promise<void>) => () => {
    setBusy(true)
    setFailed(false)
    action().then(onClose, () => {
      setFailed(true)
      setBusy(false)
    })
  }

  return (
    <Dialog title="Account and settings" onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14 }}>
        <Photo user={user} size={44} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 650, overflowWrap: 'anywhere' }}>{user.name}</div>
          {provider && <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>Signed in with {provider}. Name and photo come from there.</div>}
        </div>
      </div>
      <button type="button" disabled={busy} onClick={run(downloadAccount)} style={{ ...button, width: '100%', marginTop: 16 }}>Download all my data</button>
      <p style={{ ...text, fontSize: 12 }}>One file with everything in the account. <b>Restore</b> on the projects page can read it.</p>
      {failed && <p role="alert" style={{ ...text, color: '#f87171' }}>That did not work. Please try again.</p>}
      {asking ? (
        <div style={{ marginTop: 16, padding: 12, borderRadius: 9, border: '1px solid #f87171' }}>
          <p style={{ ...text, margin: 0 }}>Delete the account, with every project in it? This cannot be undone. Projects in this browser are not touched.</p>
          <div style={actions}>
            <button type="button" autoFocus disabled={busy} onClick={() => setAsking(false)} style={button}>Keep it</button>
            <button type="button" disabled={busy} onClick={run(deleteAccount)} style={{ ...button, borderColor: '#f87171', color: '#f87171' }}>Delete my account</button>
          </div>
        </div>
      ) : (
        <div style={{ ...actions, justifyContent: 'space-between' }}>
          <button type="button" disabled={busy} onClick={() => setAsking(true)} style={{ ...button, color: 'var(--color-muted)' }}>Delete account…</button>
          <button type="button" disabled={busy} onClick={run(signOut)} style={button}>Sign out</button>
        </div>
      )}
    </Dialog>
  )
}

function Photo({ user, size }: { user: User; size: number }) {
  const [broken, setBroken] = useState(false)
  const round: React.CSSProperties = { width: size, height: size, flexShrink: 0, borderRadius: '50%' }
  if (!user.avatarUrl || broken) return <span style={{ ...round, display: 'grid', placeItems: 'center', background: 'var(--color-accent-muted)', color: 'var(--color-accent)' }}><UserRound size={size * 0.65} /></span>
  return <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} style={{ ...round, objectFit: 'cover', background: 'var(--color-accent-muted)' }} />
}

/** The browser's own dialog: it keeps the focus inside, closes on Escape, and gives the focus back. */
function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => e.target === e.currentTarget && onClose()} style={{ width: 400, maxWidth: 'calc(100vw - 40px)', margin: 'auto', padding: 0, borderRadius: 12, border: '1px solid var(--color-line-strong)', background: 'var(--color-elevated)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)' }}>
      <div style={{ position: 'relative', padding: 20 }}>
        <h2 id={titleId} style={{ margin: 0, fontSize: 15 }}>{title}</h2>
        <button type="button" aria-label="Close" onClick={onClose} style={{ ...bare, position: 'absolute', top: 16, right: 16 }}><X size={15} /></button>
        {children}
      </div>
    </dialog>
  )
}

const text: React.CSSProperties = { margin: '10px 0 0', fontSize: 13, lineHeight: 1.5, color: 'var(--color-muted)' }
const actions: React.CSSProperties = { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }
const button: React.CSSProperties = { padding: '8px 14px', borderRadius: 8, border: '1px solid var(--color-line)', background: 'var(--color-surface)', color: 'var(--color-foreground)', fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }
const bare: React.CSSProperties = { display: 'grid', padding: 3, border: 0, background: 'transparent', color: 'var(--color-muted)', cursor: 'pointer' }
