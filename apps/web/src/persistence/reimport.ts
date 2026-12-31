import type { AalDocument } from '@artimus/aal-spec'
import type { Architecture, ArtimusRepository } from './repository'

/** Made by reading code. */
export const fromCode = (doc: AalDocument): boolean =>
  doc.components.some((c) => typeof (c.metadata.ingest as { key?: unknown } | undefined)?.key === 'string')

/** The architecture that an imported document is a newer version of. Only for diagrams made from code: others have nothing to match by. */
export function existingFor(architectures: readonly Architecture[], fresh: AalDocument): Architecture | undefined {
  if (!fromCode(fresh)) return undefined
  const candidates = architectures.filter((a) => fromCode(a.aal))
  return candidates.find((a) => a.aal.system.name === fresh.system.name) ?? candidates.find((a) => a.name === fresh.system.name)
}

/** Brings an architecture up to date with newer code. A snapshot is taken first; manual edits survive. */
export async function updateFromImport(repo: ArtimusRepository, existing: Architecture, fresh: AalDocument): Promise<void> {
  const { mergeIngest } = await import('@artimus/ingest/merge')
  const { doc } = await mergeIngest(existing.aal, fresh)
  await repo.createVersion(existing.id, 'Before re-import')
  await repo.saveArchitecture(existing.id, doc, existing.revision)
}
