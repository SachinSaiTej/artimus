/** Ingest a directory: read manifests, detect, assemble, lay out. Never executes repository code. */
import path from 'node:path'
import type { AalDocument, ValidationIssue } from '@artimus/aal-spec'
import { checkAalDocument } from '@artimus/aal-spec'
import { layoutDocument } from '@artimus/layout'
import { assemble } from './assemble'
import { mergeIngest, type MergeSummary } from './merge'
import { composeDetector } from './detectors/compose'
import { kubernetesDetector } from './detectors/kubernetes'
import { terraformDetector } from './detectors/terraform'
import { emptyDetections, type Detections, type Detector } from './types'
import { readCandidateFiles } from './walk'

export const DETECTORS: readonly Detector[] = [composeDetector, kubernetesDetector, terraformDetector]

export interface IngestReport {
  filesRead: string[]
  skipped: string[]
  notes: string[]
  componentCount: number
  connectionCount: number
  issues: ValidationIssue[]
  /** Present when merging into a previous document. */
  merge?: MergeSummary
}

export interface IngestOptions {
  detectors?: readonly Detector[]
  systemName?: string
  /** A previous ingest (possibly hand-edited) to merge into. */
  previous?: AalDocument
}

export function detectAll(root: string, detectors: readonly Detector[]): { detections: Detections; filesRead: string[]; skipped: string[] } {
  const detections = emptyDetections()
  const filesRead: string[] = []
  const skipped: string[] = []
  for (const detector of detectors) {
    const walk = readCandidateFiles(root, detector.matches)
    skipped.push(...walk.skipped)
    if (walk.files.length === 0) continue
    filesRead.push(...walk.files.map((f) => f.path))
    const found = detector.detect(walk.files)
    detections.components.push(...found.components)
    detections.connections.push(...found.connections)
    detections.notes.push(...found.notes)
  }
  return { detections, filesRead, skipped }
}

export async function ingestDirectory(root: string, options: IngestOptions = {}): Promise<{ doc: AalDocument; report: IngestReport }> {
  const absolute = path.resolve(root)
  const { detections, filesRead, skipped } = detectAll(absolute, options.detectors ?? DETECTORS)
  const name = options.systemName ?? path.basename(absolute)
  const { doc } = assemble(detections, {
    systemId: name,
    systemName: name,
    description: `Ingested from ${filesRead.length} manifest file(s) by artimus ingest.`,
  })
  let laidOut: AalDocument
  let merge: MergeSummary | undefined
  if (options.previous) {
    const merged = await mergeIngest(options.previous, doc)
    laidOut = merged.doc
    merge = merged.summary
  } else {
    laidOut = await layoutDocument(doc)
  }
  return {
    doc: laidOut,
    report: {
      ...(merge ? { merge } : {}),
      filesRead,
      skipped,
      notes: detections.notes,
      componentCount: laidOut.components.length,
      connectionCount: laidOut.connections.length,
      issues: checkAalDocument(laidOut),
    },
  }
}
