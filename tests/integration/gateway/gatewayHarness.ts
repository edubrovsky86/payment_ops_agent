import { randomUUID } from 'node:crypto'

import { z } from 'zod'

import { AuditLogRepository, CaseRepository } from '../../../src/cases'
import { CaseOpenerRepository } from '../../../src/cases/caseOpener.repository'
import { decideRoute } from '../../../src/rules/evaluateRules/evaluateRules'
import { GatewayService } from '../../../src/gateway/proposals/gateway.service'
import { ProposalRepository } from '../../../src/gateway/proposals/proposal.repository'
import { LedgerKey, transferEntries } from '../../../src/ledger'
import { LedgerRepository } from '../../../src/ledger/ledgerRepository/ledger.repository'
import { SepaReasonCode } from '../../../contract/rails/reasonCodes'
import { MockClock } from '../../../src/testing/mocks/mockClock'
import { accountIdSchema, paymentIdSchema } from '../../../contract/ids/entityIds.types'
import { evidenceBundleSchema } from '../../../contract/cases/evidenceBundle.types'
import { LedgerReason } from '../../../contract/ledger/ledger.enums'
import { Currency } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minorUnits'
import { PaymentEventType, PaymentStatus } from '../../../contract/payments/payment.types'
import { proposalSchema } from '../../../contract/gateway/proposal.types'
import { Role } from '../../../contract/auth/session.types'
import { TestDatabases } from '../ledger/testDatabase'
import { MockResendPaymentRepository } from './mockResendPaymentRepository'

import type { Database } from '../../../src/db'
import type { LedgerEntry, LedgerTransaction } from '../../../src/ledger'
import type { CaseId, PaymentId, ProposalId } from '../../../contract/ids/entityIds.types'
import type { EvidenceBundle } from '../../../contract/cases/evidenceBundle.types'
import type { Proposal } from '../../../contract/gateway/proposal.types'
import type { ProposalAuthor } from '../../../src/gateway/proposals/proposalAuthors'
import { ProposalAuthorType } from '../../../src/gateway'
import type { SubmitProposalRequest, SubmittedProposal, UserActor } from '../../../src/gateway'

export const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'

const CUSTOMER_EUR = 'acme_gmbh_eur'
const CUSTOMER_USDC = 'acme_gmbh_usdc'
const LEASE_MS = 60_000
export const WORKER = 'worker-1'
const OPENED_AT = new Date('2026-03-10T12:00:00.000Z')
const DEBTOR_IBAN = 'DE00000000000000000099'
const CREDITOR_IBAN = 'FR1420041010050500013M02606'
/** A valid IBAN a customer writes in a message, so the token map gives it a free-text token. */
export const CORRECTED_IBAN = 'DE89370400440532013000'

export const RULES_AUTHOR: ProposalAuthor = { type: 'rulesAuthor' }
export const AGENT_AUTHOR: ProposalAuthor = { type: 'agentAuthor', model: 'mock-model', promptVersion: 'v1' }
export const ANA: UserActor = { type: 'userActor', name: 'Ana', role: Role.Ops }
export const BEN: UserActor = { type: 'userActor', name: 'Ben', role: Role.Ops }
export const CY: UserActor = { type: 'userActor', name: 'Cy', role: Role.Ops }
export const COMPLIANCE: UserActor = { type: 'userActor', name: 'Dana', role: Role.Compliance }

export interface Harness {
  readonly db: Database
  readonly ledger: LedgerRepository
  readonly gateway: GatewayService
  readonly cases: CaseRepository
  readonly audit: AuditLogRepository
  readonly resendPayments: MockResendPaymentRepository
  readonly opener: CaseOpenerRepository
}

export interface NewCase {
  /** In major units (default 100). */
  readonly amountMajor?: bigint
  readonly reasonCode?: SepaReasonCode
  /** A stablecoin payment instead of SEPA. */
  readonly stablecoin?: boolean
  /** The beneficiary name (default: no sanctions match). */
  readonly creditorName?: string
}

export interface OpenedCase {
  readonly caseId: CaseId
  readonly paymentId: PaymentId
  readonly amount: bigint
}

interface FailedPayment {
  readonly amount: bigint
  readonly stablecoin: boolean
  readonly reasonCode: SepaReasonCode | undefined
  readonly creditorName: string
}

export function humanAuthor(user: UserActor): ProposalAuthor {
  return { type: 'humanAuthor', displayName: user.name, role: user.role }
}

/** Creates throwaway databases and drops them at the end of the file's tests. */
export const databases = new TestDatabases(databaseUrl)

export async function createHarness(): Promise<Harness> {
  const { db } = await databases.create()
  const ledger = new LedgerRepository(db)
  const resendPayments = new MockResendPaymentRepository()

  return {
    db,
    ledger,
    resendPayments,
    gateway: new GatewayService({ db, ledger, accounts: ledger, resendPayments }),
    cases: new CaseRepository(db),
    audit: new AuditLogRepository(db),
    opener: new CaseOpenerRepository(db, new MockClock(OPENED_AT), decideRoute),
  }
}

async function postHoldAndFailure(
  harness: Harness,
  paymentId: PaymentId,
  move: { readonly customer: string; readonly suffix: string; readonly amount: bigint },
): Promise<void> {
  const money = { amount: toMinorUnits(move.amount), currency: move.suffix === 'sepa' ? Currency.Eur : Currency.Usdc }

  const transfer = (from: string, to: string): LedgerEntry[] =>
    transferEntries({ from: accountIdSchema.parse(from), to: accountIdSchema.parse(to) }, money)

  await harness.ledger.post({
    entries: transfer(move.customer, `holds_${move.suffix}`),
    idempotencyKey: LedgerKey.hold(paymentId),
    reason: LedgerReason.PaymentHold,
    reference: { paymentId },
  })

  await harness.ledger.post({
    entries: transfer(`holds_${move.suffix}`, `suspense_${move.suffix}`),
    idempotencyKey: LedgerKey.fail(paymentId),
    reason: LedgerReason.PaymentFail,
    reference: { paymentId },
  })
}

async function insertFailedPayment(harness: Harness, options: FailedPayment): Promise<PaymentId> {
  const id = randomUUID()
  const customer = options.stablecoin ? CUSTOMER_USDC : CUSTOMER_EUR
  const suffix = options.stablecoin ? 'stable' : 'sepa'

  await harness.db
    .insertInto('payments')
    .values({
      id,
      idempotency_key: id,
      rail: options.stablecoin ? 'stablecoin' : 'sepa',
      status: PaymentStatus.Failed,
      amount: options.amount,
      currency: options.stablecoin ? 'USDC' : 'EUR',
      debit_account_id: customer,
      debtor_name: 'Acme GmbH',
      debtor_account: DEBTOR_IBAN,
      creditor_name: options.creditorName,
      creditor_account: CREDITOR_IBAN,
      remittance_text: 'Invoice 42',
      created_at: OPENED_AT,
    })
    .execute()

  await harness.db
    .insertInto('payment_events')
    .values({
      id: `${id}:failure`,
      payment_id: id,
      type: PaymentEventType.Failed,
      reason_code: options.stablecoin ? 'SC_WRONG_NETWORK' : (options.reasonCode ?? SepaReasonCode.NarrativeReason),
      occurred_at: OPENED_AT,
    })
    .execute()

  const paymentId = paymentIdSchema.parse(id)

  await postHoldAndFailure(harness, paymentId, { customer, suffix, amount: options.amount })

  return paymentId
}

async function claim(harness: Harness): Promise<void> {
  await harness.cases.claimNext({ workerId: WORKER, leaseMs: LEASE_MS })
}

/**
 * A failed payment with its real ledger history (hold, then the move to suspense) and a case a worker has
 * claimed, so the case is `processing` like when the router calls the gateway.
 */
export async function openClaimedCase(harness: Harness, options: NewCase = {}): Promise<OpenedCase> {
  const stablecoin = options.stablecoin === true
  const amount = (options.amountMajor ?? 100n) * (stablecoin ? 1_000_000n : 100n)

  const paymentId = await insertFailedPayment(harness, {
    amount,
    stablecoin,
    reasonCode: options.reasonCode,
    creditorName: options.creditorName ?? 'Hans Becker',
  })

  const { caseId } = await harness.opener.openCase(paymentId)

  await claim(harness)

  return { caseId, paymentId, amount }
}

/** Rewrites the stored evidence of a case. */
export async function changeEvidence(
  harness: Harness,
  caseId: CaseId,
  change: (evidence: EvidenceBundle) => EvidenceBundle,
): Promise<void> {
  const record = await harness.cases.findCase(caseId)

  if (record === undefined) throw new Error('case missing')

  await harness.db
    .updateTable('cases')
    .set({ evidence: z.encode(evidenceBundleSchema, change(record.evidence)) })
    .where('id', '=', caseId)
    .execute()
}

/** Replaces the customer messages of the case evidence, as the customer-reply flow will. */
export async function addCustomerMessage(harness: Harness, caseId: CaseId, text: string): Promise<void> {
  await changeEvidence(harness, caseId, (evidence) => ({
    ...evidence,
    customerMessages: [{ receivedAt: OPENED_AT.toISOString(), text }],
  }))
}

export function proposal(input: Record<string, unknown> & { readonly action: string }): Proposal {
  return proposalSchema.parse({
    params: {},
    confidence: 'high',
    reasoning: 'Test reasoning',
    evidenceRefs: [],
    ...input,
  })
}

export async function balanceOf(harness: Harness, account: string): Promise<bigint> {
  return (await harness.ledger.getBalance(accountIdSchema.parse(account))).amount
}

export function reviewer(name: string, role: Role = Role.Ops): UserActor {
  return { type: 'userActor', name, role }
}

/**
 * Submits like the router does: with the lease holder of the claimed case. A reviewer edits the proposal open now,
 * unless the request names the one they saw (`replacesProposalId`).
 */
export async function submit(harness: Harness, request: SubmitProposalRequest): Promise<SubmittedProposal> {
  const seen =
    request.author.type === ProposalAuthorType.HumanAuthor && request.replacesProposalId === undefined
      ? { replacesProposalId: (await new ProposalRepository(harness.db).openProposalId(request.caseId)) ?? null }
      : {}

  return harness.gateway.submit({ lockedBy: WORKER, ...seen, ...request })
}

/** Submits a proposal that must be stored, and returns its id. */
export async function submitStored(
  harness: Harness,
  request: { readonly caseId: CaseId; readonly proposal: Proposal; readonly author: ProposalAuthor },
): Promise<ProposalId> {
  const result = await submit(harness, request)

  if (result.type !== 'proposalStored') throw new Error(`Expected a stored proposal, got ${JSON.stringify(result)}`)

  return result.proposalId
}

/** The ledger transactions a reason produced, with their entries. */
export async function transactionsOf(harness: Harness, reason: LedgerReason): Promise<readonly LedgerTransaction[]> {
  const all = await harness.ledger.listTransactions({ limit: 1_000 })

  return all.filter((transaction) => transaction.reason === reason)
}

/** The agent escalates the case, so a reviewer can propose a fix for it. */
export async function escalateCase(harness: Harness, caseId: CaseId): Promise<void> {
  const escalate = proposal({ action: 'escalate', params: { reason: 'Needs a reviewer' } })

  await submit(harness, { caseId, proposal: escalate, author: AGENT_AUTHOR })
}

/** The dry-run entries of an open proposal. */
export async function previewEntries(harness: Harness, proposalId: ProposalId): Promise<readonly LedgerEntry[]> {
  const preview = await harness.gateway.peek(proposalId)

  if (preview.type === 'proposalInvalidated') throw new Error(preview.reason)

  return preview.entries
}
