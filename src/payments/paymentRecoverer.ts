/** How much a recovery run did. */
export interface PaymentRecoveryResult {
  /** True when another run was still going, so this call did nothing. */
  readonly skipped: boolean
  readonly resubmitted: number
  readonly eventsReplayed: number
  readonly casesConfirmed: number
}

/** Repairs what a crash, an outage or a slow rail leaves behind. `PaymentRecovery` implements it. */
export interface PaymentRecoverer {
  /** Runs the repair steps once and returns what the run did. */
  recoverStuckPayments(): Promise<PaymentRecoveryResult>
}
