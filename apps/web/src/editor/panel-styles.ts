/** Shared by the smaller cards of the Simulate panel. */
import type { CSSProperties } from 'react'

export const labelStyle: CSSProperties = { display: 'block', fontSize: 11.5, color: 'var(--color-muted)', marginBottom: 4 }

export const inputStyle: CSSProperties = {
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

export const headingStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  fontSize: 11,
  textTransform: 'uppercase',
  letterSpacing: 0.6,
  color: 'var(--color-subtle)',
  marginBottom: 10,
}

export const iconBtn: CSSProperties = { display: 'grid', placeItems: 'center', flexShrink: 0, width: 24, height: 24, padding: 0, border: 0, borderRadius: 6, background: 'transparent', color: 'var(--color-muted)', cursor: 'pointer' }

export const smallBtn: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '6px 10px',
  borderRadius: 7,
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-foreground)',
  fontFamily: 'var(--font-sans)',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
}
