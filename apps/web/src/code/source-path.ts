import type { SourceFolders } from '../persistence/source-folders'

/** `/work/shop/`, `C:\work\shop` → without the last separator. Undefined when it is not a full path. */
export function cleanFolder(text: string): string | undefined {
  const folder = text.trim().replace(/^(["'])(.*)\1$/, '$2').replaceAll('\\', '/').replace(/(.)\/+$/, '$1')
  return /^(\/|[A-Za-z]:\/)/.test(folder) ? folder : undefined
}

/** Opens a file in VS Code. File names come from imported documents, so one that leaves the folder is refused. */
export function editorLink(folder: string, file: string, line?: number): string | undefined {
  const parts = file.replaceAll('\\', '/').split('/')
  if (file.startsWith('/') || /^[A-Za-z]:/.test(file) || parts.some((p) => p === '..')) return undefined
  const path = `${folder === '/' ? '' : folder.replace(/^(?=[A-Za-z]:)/, '/')}/${parts.join('/')}`
  return `vscode://file${path.split('/').map(encodeURIComponent).join('/').replace(/%3A/g, ':')}${line ? `:${line}` : ''}`
}

/** Services of one system usually lie next to each other: `/work/order-service` suggests `/work/payment-service`. */
export function suggestFolder(folders: SourceFolders, name: string): string {
  for (const { folder, name: other } of Object.values(folders)) if (folder.endsWith(`/${other}`)) return `${folder.slice(0, -other.length)}${name}`
  return ''
}
