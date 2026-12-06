/**
 * Whether two display names are the same reviewer, compared as the gateway policy compares a proposal's author with
 * its approver. The gateway matches earlier approvals by exact name, so for those this is stricter than the gateway.
 */
export function sameReviewer(a: string, b: string): boolean {
  return a.normalize('NFKC').trim().toLowerCase() === b.normalize('NFKC').trim().toLowerCase()
}
