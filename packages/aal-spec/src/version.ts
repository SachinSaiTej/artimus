/**
 * AAL schema versioning.
 *
 * Policy (v1): `aalVersion` is a required string. The parser accepts a document
 * structurally regardless of version, then semantic validation flags an
 * unsupported version as an ERROR. Migrations (older → current) will be added as
 * pure functions here when v1.x / v2 land, so an old document is upgraded on load
 * rather than rejected. Unknown *fields* are always preserved (forward-compat).
 */
export const SUPPORTED_AAL_VERSIONS = ['1.0', '1.1', '1.2', '1.3', '1.4', '1.5'] as const
export type AalVersion = (typeof SUPPORTED_AAL_VERSIONS)[number]

/**
 * The version new documents are created with.
 * 1.1 (2026-12-25): additive optional fields only — component `replicas`,
 * `availability`, `queueCapacity`; fault `startSeconds`, `durationSeconds`.
 * 1.2 (2026-12-29): additive optional fields only — connection `retryBackoffMs`,
 * `optional`, `circuitBreaker`; component `monthlyCostUsd`.
 * 1.3 (2026-12-30): additive optional fields only — document `requestTypes`,
 * workload `traffic`, component `autoscaling`.
 * 1.4 (2026-12-30): additive optional fields only — group `kind`, `parentId`,
 * `position`, `size`; document `network`.
 * 1.5 (2026-12-30): additive optional fields only — component `product` and
 * `standby`; `cloud` on the document and on a region.
 * Every older document is a valid 1.5 document; no migration needed.
 */
export const AAL_VERSION: AalVersion = '1.5'

export function isSupportedAalVersion(version: string): version is AalVersion {
  return (SUPPORTED_AAL_VERSIONS as readonly string[]).includes(version)
}
