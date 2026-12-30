/** Form fields of the inspector. Text and numbers are committed on Enter or when leaving the field. */
export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 11,
        textTransform: 'uppercase',
        letterSpacing: 0.6,
        color: 'var(--color-subtle)',
      }}
    >
      {children}
    </div>
  )
}

export function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 10,
        padding: '6px 0',
        fontSize: 12.5,
        borderBottom: '1px solid var(--color-line)',
      }}
    >
      <span style={{ color: 'var(--color-muted)' }}>{label}</span>
      <span
        style={{
          color: 'var(--color-foreground)',
          fontFamily: mono ? 'var(--font-mono)' : undefined,
          fontSize: mono ? 11 : 12.5,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          maxWidth: 160,
        }}
      >
        {value}
      </span>
    </div>
  )
}

export function TextField({
  label,
  value,
  placeholder,
  onCommit,
}: {
  label: string
  value: string
  placeholder?: string
  onCommit: (value: string) => void
}) {
  return (
    <label style={fieldStyle}>
      <span style={fieldLabelStyle}>{label}</span>
      <input
        defaultValue={value}
        key={value}
        placeholder={placeholder}
        onBlur={(e) => onCommit(e.target.value.trim())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        style={inputStyle}
      />
    </label>
  )
}

export function TextAreaField({ label, value, placeholder, onCommit }: { label: string; value: string; placeholder: string; onCommit: (value: string) => void }) {
  return (
    <label style={fieldStyle}>
      <span style={fieldLabelStyle}>{label}</span>
      <textarea
        defaultValue={value}
        key={value}
        rows={2}
        placeholder={placeholder}
        onBlur={(e) => {
          if (e.target.value.trim() !== value) onCommit(e.target.value)
        }}
        style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.45, fieldSizing: 'content', minHeight: 50, maxHeight: 220 } as React.CSSProperties}
      />
    </label>
  )
}

export function NumberField({
  label,
  value,
  placeholder = '—',
  onCommit,
}: {
  label: string
  value: number | undefined
  placeholder?: string
  onCommit: (value: number | undefined) => void
}) {
  return (
    <label style={fieldStyle}>
      <span style={fieldLabelStyle}>{label}</span>
      <input
        type="number"
        min={0}
        defaultValue={value ?? ''}
        key={value ?? ''}
        step="any"
        placeholder={placeholder}
        onBlur={(e) => {
          const raw = e.target.value.trim()
          if (raw === '') return onCommit(undefined)
          const n = Number(raw)
          onCommit(Number.isFinite(n) && n >= 0 ? n : undefined)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        style={inputStyle}
      />
    </label>
  )
}

export function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 11, fontSize: 12, lineHeight: 1.4, color: 'var(--color-foreground)', cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: 2, accentColor: 'var(--color-accent)' }} />
      {label}
    </label>
  )
}

export function SelectField({
  label,
  value,
  options,
  labels,
  onChange,
}: {
  label: string
  value: string
  options: readonly string[]
  /** What to show instead of the value. */
  labels?: Record<string, string>
  onChange: (value: string) => void
}) {
  return (
    <label style={fieldStyle}>
      <span style={fieldLabelStyle}>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} style={inputStyle}>
        {options.map((o) => (
          <option key={o} value={o}>
            {labels?.[o] ?? o}
          </option>
        ))}
      </select>
    </label>
  )
}

const fieldStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: 11,
}

const fieldLabelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 11.5,
  color: 'var(--color-muted)',
  marginBottom: 4,
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '7px 9px',
  borderRadius: 7,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-foreground)',
  fontSize: 12.5,
  fontFamily: 'var(--font-sans)',
  outline: 'none',
  boxSizing: 'border-box',
}
