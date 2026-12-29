/** Ingest a directory: read manifests and source code, detect, assemble, lay out. Never executes repository code. */
import path from 'node:path'
import type { AalDocument, ValidationIssue } from '@artimus/aal-spec'
import { checkAalDocument } from '@artimus/aal-spec'
import { layoutDocument } from '@artimus/layout'
import { assemble } from './assemble'
import { mergeIngest, type MergeSummary } from './merge'
import { composeDetector } from './detectors/compose'
import { kubernetesDetector } from './detectors/kubernetes'
import { terraformDetector } from './detectors/terraform'
import { buildArchitecture, mergeManifests } from './code/architecture'
import { readCodebase, type CodeCoverage } from './code/codebase'
import { findUnrecognised, type UnrecognisedLibrary } from './code/unrecognised'
import { discoverProjects, isProjectFile } from './code/projects'
import { isProductionSource } from './code/languages'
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
  /** What the source reader covered. */
  code: CodeCoverage
  /** API and message paths found in the code. */
  flowCount: number
  /** Scheduled jobs and background loops, with their timing. */
  jobs: { name: string; timing: string; component: string }[]
  /** Imported packages no rule covers; calls they make are missing from the diagram. */
  unrecognised: UnrecognisedLibrary[]
  /** Connections in the code that no API, message, job, or start-up code was found to use. */
  unreached: { from: string; to: string }[]
  /** No service, database, or other component was found at all. */
  nothingFound: boolean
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
  const manifests = detectAll(absolute, options.detectors ?? DETECTORS)
  const { filesRead, skipped } = manifests
  const name = options.systemName ?? path.basename(absolute)
  const codebase = await readCodebase(absolute)
  let detections = mergeManifests(manifests.detections)
  if (codebase.files.length > 0) {
    const projectFiles = readCandidateFiles(absolute, (p) => isProjectFile(p) && isProductionSource(p)).files
    detections = buildArchitecture(discoverProjects(codebase.files, projectFiles, path.basename(absolute)), detections)
  }
  const { doc } = assemble(detections, {
    systemId: name,
    systemName: name,
    description: `Ingested from ${codebase.files.length} source file(s) and ${filesRead.length} infrastructure file(s) by artimus ingest.`,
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
  const nameOf = (id: string): string => laidOut.components.find((c) => c.id === id)?.name ?? id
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
      code: codebase.coverage,
      unrecognised: findUnrecognised(codebase.files),
      unreached: laidOut.connections.filter((c) => c.metadata.unreached).map((c) => ({ from: nameOf(c.from), to: nameOf(c.to) })),
      flowCount: detections.flows?.filter((f) => f.kind !== 'schedule').length ?? 0,
      jobs: detections.components.flatMap((c) => (c.schedules ?? []).map((s) => ({ ...s, component: c.name }))),
      nothingFound: detections.components.length === 0,
    },
  }
}
