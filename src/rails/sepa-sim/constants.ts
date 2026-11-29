/** Kinds of outcome a scenario can give a payment. Stored in scenario files: values never change. */
export const SepaOutcomeType = {
  Settle: 'settle',
  Reject: 'reject',
  Refuse: 'refuse',
  SettleThenReturn: 'settleThenReturn',
} as const
export type SepaOutcomeType = (typeof SepaOutcomeType)[keyof typeof SepaOutcomeType]

/** Time from submit to settlement or rejection when a scenario gives no delay. A SEPA Credit Transfer is not instant. */
export const DEFAULT_SETTLE_DELAY_MS = 5_000

/** Time from settlement to the return when a scenario gives no delay. Returns come days later in real life. */
export const DEFAULT_RETURN_DELAY_MS = 60_000

/** Rail event kinds. They are part of the stable event ids. */
export const SepaEventKind = {
  Accepted: 'accepted',
  Settled: 'settled',
  Rejected: 'rejected',
  Returned: 'returned',
} as const
export type SepaEventKind = (typeof SepaEventKind)[keyof typeof SepaEventKind]
