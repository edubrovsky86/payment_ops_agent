import { CaseRoute, CaseStatus } from '../../../contract/cases/case-enums.consts'
import { evidenceBundleSchema } from '../../../contract/cases/evidence-bundle.types'
import { caseIdSchema, proposalIdSchema } from '../../../contract/ids/entity-ids.types'
import { ProposalStatus } from '../../../contract/gateway/proposal.types'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { RailName } from '../../../contract/rails/rail-types'
import { Currency } from '../../../contract/money/currency'

import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'
import type { Proposal } from '../../../contract/gateway/proposal.types'
import type { CaseRecord } from '../../cases/case-store.types'
import type { StoredAuthor } from '../proposal-authors'
import type { StoredProposal } from '../proposals/proposal.repository'

export const CREDITOR_IBAN = 'FR1420041010050500013M02606'
export const DEBTOR_IBAN = 'DE89370400440532013000'
const AT = '2026-01-01T10:00:00.000Z'

interface FixtureOptions {
  readonly rail?: RailName
  readonly route?: CaseRoute
  readonly amount?: bigint
}

/** A failed payment of 100.00 EUR (or USDC on the stablecoin rail) with the case evidence around it. */
export function evidenceFixture(options: FixtureOptions = {}): EvidenceBundle {
  const rail = options.rail ?? RailName.Sepa
  const currency = rail === RailName.Sepa ? Currency.Eur : Currency.Usdc

  return evidenceBundleSchema.parse({
    caseId: 'case-1',
    route: options.route ?? CaseRoute.Agent,
    payment: {
      id: 'payment-1',
      rail,
      status: PaymentStatus.Failed,
      amount: String(options.amount ?? 10_000n),
      currency,
      debtor: { name: 'Ada Lovelace', account: DEBTOR_IBAN },
      creditor: { name: 'Bob Smith', account: CREDITOR_IBAN },
      remittanceText: 'Invoice 42',
      createdAt: AT,
    },
    events: [],
    debtorAccount: { accountId: 'customer-eur', holderName: 'Ada Lovelace', currency },
    priorPayments: [],
    customerMessages: [],
    caseHistory: [],
  })
}

/** The case of an evidence bundle, in the given status. */
export function caseRecordFixture(evidence: EvidenceBundle, status: CaseStatus = CaseStatus.NeedsReview): CaseRecord {
  return {
    id: evidence.caseId,
    paymentId: evidence.payment.id,
    status,
    route: evidence.route,
    evidence,
    attempts: 0,
    createdAt: new Date(AT),
    updatedAt: new Date(AT),
  }
}

/** A stored proposal of `case-1`, open unless a status is given. */
export function storedProposalFixture(
  proposal: Proposal,
  author: StoredAuthor,
  status: ProposalStatus = ProposalStatus.Open,
): StoredProposal {
  return { id: proposalIdSchema.parse('prop-1'), caseId: caseIdSchema.parse('case-1'), status, author, proposal }
}
