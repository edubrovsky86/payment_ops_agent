import { CaseRepository } from '../cases/caseRepository'
import { AuditLogRepository } from '../cases/auditLogRepository'
import { withTransaction } from '../db/withTransaction'
import { PaymentResolutionRepository } from './paymentResolutionRepository'
import { ProposalDecisions } from './proposalDecisions'
import { peekProposal } from './proposalPeek'
import { ProposalRepository } from './proposalRepository'
import { ProposalSubmission } from './proposalSubmission'
import { RailAccountDirectory } from './railAccounts'

import type { Database } from '../db'
import type { LedgerReader } from '../ledger/ledgerReader'
import type { LedgerWriter } from '../ledger/ledgerWriter'
import type { ProposalId } from '../../contract/ids/entityIds'
import type { Transaction } from 'kysely'
import type { DB } from '../db/schema'
import type { ApprovalOutcome, FixPreview, ProposalInvalidated, RejectionOutcome } from './proposalOutcomes'
import type { ApproveProposalRequest, ProposalReviewer, RejectProposalRequest } from './proposalReviewer'
import type { ResendPaymentCreator } from './resendPaymentCreator'
import type { ProposalSubmitter, SubmitProposalRequest, SubmittedProposal } from './proposalSubmitter'

/** What the gateway is built from. */
export interface GatewayDependencies {
  readonly db: Database
  readonly ledger: LedgerWriter
  readonly accounts: Pick<LedgerReader, 'getAccountByName'>
  readonly resendPayments: ResendPaymentCreator
}

/**
 * The gateway: the only code that turns a proposal into ledger entries. Every call is one database transaction,
 * so a posting, the proposal and case status and the audit entry commit together or not at all.
 */
export class GatewayService implements ProposalSubmitter, ProposalReviewer {
  constructor(private readonly _deps: GatewayDependencies) {
    this._railAccounts = new RailAccountDirectory(_deps.accounts)
  }

  public async submit(request: SubmitProposalRequest): Promise<SubmittedProposal> {
    return withTransaction(this._deps.db, (trx) =>
      new ProposalSubmission(new CaseRepository(trx), new ProposalRepository(trx), new AuditLogRepository(trx)).run(
        request,
      ),
    )
  }

  public async approve(request: ApproveProposalRequest): Promise<ApprovalOutcome> {
    await this._railAccounts.load()
    return withTransaction(this._deps.db, (trx) => this._decisions(trx).approve(request))
  }

  public async reject(request: RejectProposalRequest): Promise<RejectionOutcome> {
    return withTransaction(this._deps.db, (trx) => this._decisions(trx).reject(request))
  }

  public async preview(proposalId: ProposalId): Promise<FixPreview | ProposalInvalidated> {
    await this._railAccounts.load()
    return withTransaction(this._deps.db, (trx) => this._decisions(trx).preview(proposalId))
  }

  public async peek(proposalId: ProposalId): Promise<FixPreview | ProposalInvalidated> {
    await this._railAccounts.load()

    return peekProposal(
      {
        proposals: new ProposalRepository(this._deps.db),
        cases: new CaseRepository(this._deps.db),
        railAccounts: this._railAccounts,
      },
      proposalId,
    )
  }

  private _decisions(trx: Transaction<DB>): ProposalDecisions {
    return new ProposalDecisions({
      trx,
      cases: new CaseRepository(trx),
      proposals: new ProposalRepository(trx),
      audit: new AuditLogRepository(trx),
      ledger: this._deps.ledger.withTransaction(trx),
      payments: new PaymentResolutionRepository(trx),
      resendPayments: this._deps.resendPayments,
      railAccounts: this._railAccounts,
    })
  }

  private readonly _railAccounts: RailAccountDirectory
}
