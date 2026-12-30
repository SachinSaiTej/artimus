/**
 * Where the code of each design lies on this computer, to open files in an editor.
 * Kept in this browser only: a path on someone's disk does not belong in a design,
 * an export, or a link.
 */
const KEY = 'artimus.source-folders'
export type SourceFolders = Record<string, { folder: string; name: string }>

export function readSourceFolders(): SourceFolders {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (typeof stored !== 'object' || stored === null) return {}
    return Object.fromEntries(Object.entries(stored).filter(([, v]) => typeof v?.folder === 'string' && typeof v?.name === 'string'))
  } catch {
    return {}
  }
}

/** False when the browser refuses to store it (private mode, full storage). */
export function saveSourceFolder(architecture: string, folder: string, name: string): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readSourceFolders(), [architecture]: { folder, name } }))
    return true
  } catch {
    return false
  }
}
