/** @artimus/ingest — manifests (compose, Kubernetes, Terraform) → AAL. Read-only; no AI. */
export * from './types'
export * from './rules'
export * from './hosts'
export { assemble, slug, IngestError, USERS_KEY, BASELINE_SCENARIO_ID, BASELINE_RATE_RPS } from './assemble'
export { ingestDirectory, detectAll, DETECTORS, type IngestReport, type IngestOptions } from './ingest'
export { composeDetector } from './detectors/compose'
export { kubernetesDetector } from './detectors/kubernetes'
export { readCandidateFiles, SKIPPED_DIRECTORIES, MAX_FILE_BYTES } from './walk'
