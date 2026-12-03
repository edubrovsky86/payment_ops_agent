import { AccountKind, LedgerReason } from '../../../contract/ledger/ledgerEnums'
import { ApprovalDecision } from '../../../contract/gateway/proposal'
import { CaseRoute } from '../../../contract/cases/caseEnums'
import { Role } from '../../../contract/auth/session'
import { isSameName } from '../policy'

import type { AccountId, TransactionId } from '../../../contract/ids/entityIds'
import type { MinorUnits } from '../../../contract/money/minorUnits'
import type { LedgerEntry } from '../../ledger/ledger'
import type { UserActor } from '../policy'

/**
 * Approvals a reversal needs, from two people other than the requester. A reversal moves money outside every fix
 * policy (no amount limit, no case), so it gets the strictest review the gateway has: four eyes besides the requester.
 */
export const REVERSAL_APPROVALS_REQUIRED = 2

/** Why the gateway refuses a reversal request or a decision on one. Stored in the audit reason, never changed. */
export const ReversalRefusalCode = {
  ReversalOfReversal: 'reversal_of_reversal',
  AlreadyReversed: 'already_reversed',
  RequestAlreadyOpen: 'request_already_open',
  NotManualPosting: 'not_manual_posting',
  CustomerBalanceTooLow: 'customer_balance_too_low',
  RequesterCannotApprove: 'requester_cannot_approve',
} as const
export type ReversalRefusalCode = (typeof ReversalRefusalCode)[keyof typeof ReversalRefusalCode]

/** A refusal with the reason shown to the user and written to the audit log. */
export interface ReversalRefusal {
  readonly code: ReversalRefusalCode
  readonly reason: string
}

/** An account a reversal touches: its kind and its balance, read under the account lock. */
export interface ReversalAccount {
  readonly kind: AccountKind
  readonly balance: MinorUnits
}

/** What the gateway reads, under the transaction's lock, to decide whether a posted transaction may be reversed. */
export interface ReversalFacts {
  readonly reason: LedgerReason
  /** The entries of the transaction to reverse. The reversal posts them negated. */
  readonly entries: readonly LedgerEntry[]
  /** The reversal already posted for it, if any. */
  readonly reversedBy: TransactionId | null
  /** Whether another open request already asks for its reversal. */
  readonly otherOpenRequest: boolean
  /** Every account of the transaction. */
  readonly accounts: ReadonlyMap<AccountId, ReversalAccount>
}

/** A stored decision on a reversal request. */
export interface ReversalDecisionRecord {
  readonly reviewer: string
  readonly decision: ApprovalDecision
}

/** The only postings an operator may reverse: those a person made by hand (docs/domain.md, Reversals). */
const MANUAL_POSTING_REASONS: readonly LedgerReason[] = [LedgerReason.Funding]

function refusal(code: ReversalRefusalCode, reason: string): ReversalRefusal {
  return { code, reason }
}

/** A customer account the reversal debits must still hold the money. The reversal posts each entry negated. */
function customerBalanceRefusal(facts: ReversalFacts): ReversalRefusal | undefined {
  const takenBack = new Map<AccountId, bigint>()

  for (const entry of facts.entries) {
    takenBack.set(entry.accountId, (takenBack.get(entry.accountId) ?? 0n) + entry.amount)
  }

  const short = [...takenBack].find(([accountId, amount]) => {
    const account = facts.accounts.get(accountId)

    return account?.kind === AccountKind.Customer && account.balance - amount < 0n
  })

  if (short === undefined) return undefined

  return refusal(
    ReversalRefusalCode.CustomerBalanceTooLow,
    `Customer account ${short[0]} no longer holds the amount the reversal takes back`,
  )
}

/**
 * Whether a posted transaction may be reversed now. Pure: checked when the request is made and again on the last
 * approval, because balances can change in between.
 * - Only a manual posting (`funding`) is reversed. Every system posting follows a payment or a case: reversing one would
 *   make the ledger disagree with a status (a rejected payment's hold reversed after its release credits the customer
 *   twice; a reversed fix leaves suspense with no open case), so those are corrected by a forward fix instead.
 * - A transaction is reversed once, through one open request at a time.
 * - A customer account never goes below zero: the customer may have spent the money since.
 * @param facts - the transaction and its accounts, read under the lock
 * @returns the refusal, or `undefined` when the reversal may go ahead
 */
export function reversalRefusal(facts: ReversalFacts): ReversalRefusal | undefined {
  if (facts.reason === LedgerReason.Reversal) {
    return refusal(ReversalRefusalCode.ReversalOfReversal, 'A reversal cannot be reversed')
  }

  if (!MANUAL_POSTING_REASONS.includes(facts.reason)) {
    return refusal(
      ReversalRefusalCode.NotManualPosting,
      `Only a manual posting (funding) can be reversed; a ${facts.reason} posting is corrected by a fix`,
    )
  }

  if (facts.reversedBy !== null) {
    return refusal(ReversalRefusalCode.AlreadyReversed, `The transaction is already reversed by ${facts.reversedBy}`)
  }

  if (facts.otherOpenRequest) {
    return refusal(
      ReversalRefusalCode.RequestAlreadyOpen,
      'A reversal of this transaction is already waiting for approval',
    )
  }

  return customerBalanceRefusal(facts)
}

/**
 * Whether a reviewer may make this decision. The requester may withdraw (reject) their own request but never approve
 * it. Who may act on the transaction at all is `mayHandleReversal`.
 * @param requestedBy - the requester's display name
 * @param reviewer - who decides
 * @param decision - approve or reject
 * @returns the refusal, or `undefined` when the reviewer may decide
 */
export function reversalReviewerRefusal(
  requestedBy: string,
  reviewer: UserActor,
  decision: ApprovalDecision,
): ReversalRefusal | undefined {
  if (decision === ApprovalDecision.Approve && isSameName(requestedBy, reviewer.name)) {
    return refusal(ReversalRefusalCode.RequesterCannotApprove, 'The requester of a reversal cannot approve it')
  }

  return undefined
}

/**
 * Whether a role may request or decide the reversal of a transaction. A posting of a compliance case is handled by
 * `compliance` only, the same rule as the case itself; for `ops` it does not exist.
 * @param role - the user's role
 * @param route - the route of the case the transaction belongs to, if any
 */
export function mayHandleReversal(role: Role, route: CaseRoute | undefined): boolean {
  return route !== CaseRoute.Compliance || role === Role.Compliance
}

/**
 * The decision this reviewer already made on a request, compared by name as the four-eyes check does, so a retry
 * after a lost response is answered instead of counted twice.
 * @param decisions - the request's stored decisions
 * @param reviewer - the reviewer's display name
 */
export function previousDecision(
  decisions: readonly ReversalDecisionRecord[],
  reviewer: string,
): ApprovalDecision | undefined {
  return decisions.find((stored) => isSameName(stored.reviewer, reviewer))?.decision
}
