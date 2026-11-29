/** Longer than the agent timeout plus margin, so a healthy case processor never loses its lease (docs/domain.md). */
export const CASE_LEASE_MS = 180_000

/** Two crashes on the same case means something is wrong with the case, not the process (docs/domain.md). */
export const MAX_ATTEMPTS = 3
