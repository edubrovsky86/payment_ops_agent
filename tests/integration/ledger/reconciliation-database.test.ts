import { randomUUID } from 'node:crypto'

import { sql } from 'kysely'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { planFixPosting } from '../../../src/gateway/proposals/fix-plan/fix-posting'
import { evidenceFixture } from '../../../src/gateway/__tests__/evidence-fixture'
import { LedgerKey } from '../../../src/ledger/ledger.types'
import { LedgerRepository } from '../../../src/ledger/ledger-repository/ledger.repository'
import { bucketSuspenseByAge } from '../../../src/ledger/reconciliation/bucket-suspense-by-age'
import { reconcileRail } from '../../../src/ledger/reconciliation/reconcile-rail'
import { ReconciliationRepository } from '../../../src/ledger/reconciliation.repository'
import { PaymentPoster, PostingStep } from '../../../src/payments/postings/payment-postings'
import { ReconciliationCheck, SuspenseAgeBucket } from '../../../contract/api/ledger-api.types'
import { FixAction } from '../../../contract/cases/case-enums.consts'
import {
  accountIdSchema,
  caseIdSchema,
  paymentIdSchema,
  proposalIdSchema,
} from '../../../contract/ids/entity-ids.types'
import { toMinorUnits } from '../../../contract/money/minor-units'
import { AccountKind, LedgerReason } from '../../../contract/ledger/ledger-enums.consts'
import { Currency } from '../../../contract/money/currency'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { RailName } from '../../../contract/rails/rail-types'
import { TestDatabases } from './test-database'

import type { Database } from '../../../src/db/database'
import type { RailAccounts } from '../../../src/ledger/reconciliation/reconcile-rail'
import type { PaymentRecord } from '../../../src/payments/payment-record.types'
import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const NOW = new Date('2026-03-10T12:00:00.000Z')
const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

const databases = new TestDatabases(databaseUrl)

/** One rail's system and customer account names, as seeded. */
const RAIL_ACCOUNTS = {
  [RailName.Sepa]: {
    currency: Currency.Eur,
    customer: 'acme_gmbh_eur',
    holds: 'holds_sepa',
    settlement: 'rail_settlement_sepa',
    suspense: 'suspense_sepa',
  },
  [RailName.Stablecoin]: {
    currency: Currency.Usdc,
    customer: 'acme_gmbh_usdc',
    holds: 'holds_stable',
    settlement: 'rail_settlement_stable',
    suspense: 'suspense_stable',
  },
} as const

interface Movement {
  readonly reason: LedgerReason
  readonly from: string
  readonly to: string
  readonly amount: bigint
  readonly at: Date
  readonly paymentId?: string
  readonly caseId?: string
}

afterAll(() => databases.dropAll())

function ago(ms: number): Date {
  return new Date(NOW.getTime() - ms)
}

function railAccounts(rail: RailName): RailAccounts {
  const names = RAIL_ACCOUNTS[rail]
  const account = (name: string): RailAccounts[ReconciliationCheck] => ({
    id: accountIdSchema.parse(name),
    name,
    kind: AccountKind.System,
    currency: names.currency,
  })

  return {
    [ReconciliationCheck.Holds]: account(names.holds),
    [ReconciliationCheck.RailSettlement]: account(names.settlement),
    [ReconciliationCheck.Suspense]: account(names.suspense),
  }
}

async function insertPayment(
  db: Database,
  payment: { readonly rail: RailName; readonly status: PaymentStatus; readonly amount: bigint },
): Promise<string> {
  const id = randomUUID()
  const names = RAIL_ACCOUNTS[payment.rail]

  await db
    .insertInto('payments')
    .values({
      id,
      idempotency_key: id,
      rail: payment.rail,
      status: payment.status,
      amount: payment.amount,
      currency: names.currency,
      debit_account_id: names.customer,
      debtor_name: 'Acme GmbH',
      debtor_account: 'DE00000000000000000099',
      creditor_name: 'Hans Becker',
      creditor_account: 'FR1420041010050500013M02606',
      remittance_text: 'Invoice 42',
    })
    .execute()

  return id
}

async function insertCase(db: Database, paymentId: string): Promise<string> {
  const id = `case-${paymentId}`

  await db
    .insertInto('cases')
    .values({ id, payment_id: paymentId, status: 'closed', route: 'rules', evidence: {} })
    .execute()

  return id
}

/** Posts a transfer with a chosen timestamp, which the repository cannot set, so ages can be tested. */
async function move(db: Database, rail: RailName, movement: Movement): Promise<void> {
  const currency = RAIL_ACCOUNTS[rail].currency

  await db.transaction().execute(async (trx) => {
    const { id } = await trx
      .insertInto('ledger_transactions')
      .values({
        idempotency_key: randomUUID(),
        reason: movement.reason,
        payment_id: movement.paymentId ?? null,
        case_id: movement.caseId ?? null,
        created_at: movement.at,
      })
      .returning('id')
      .executeTakeFirstOrThrow()

    await trx
      .insertInto('ledger_entries')
      .values([
        { transaction_id: id, account_id: movement.from, amount: -movement.amount, currency },
        { transaction_id: id, account_id: movement.to, amount: movement.amount, currency },
      ])
      .execute()
  })
}

/**
 * A book of SEPA and stablecoin payments in every state, posted as src/ledger/README.md describes, plus one submitted SEPA
 * payment whose hold is missing (a break).
 */
async function seedBook(db: Database): Promise<void> {
  const sepa = RAIL_ACCOUNTS[RailName.Sepa]
  const stable = RAIL_ACCOUNTS[RailName.Stablecoin]

  const hold = (rail: RailName, paymentId: string, amount: bigint, at: Date): Promise<void> =>
    move(db, rail, {
      reason: LedgerReason.PaymentHold,
      from: RAIL_ACCOUNTS[rail].customer,
      to: RAIL_ACCOUNTS[rail].holds,
      amount,
      at,
      paymentId,
    })

  // Failed nine days ago: open in suspense.
  const failed = await insertPayment(db, { rail: RailName.Sepa, status: PaymentStatus.Failed, amount: 1_000n })
  await hold(RailName.Sepa, failed, 1_000n, ago(10 * DAY_MS))
  await move(db, RailName.Sepa, {
    reason: LedgerReason.PaymentFail,
    from: sepa.holds,
    to: sepa.suspense,
    amount: 1_000n,
    at: ago(9 * DAY_MS),
    paymentId: failed,
  })

  // Settled, then returned two hours ago: open in suspense.
  const returned = await insertPayment(db, { rail: RailName.Sepa, status: PaymentStatus.Returned, amount: 2_500n })
  await hold(RailName.Sepa, returned, 2_500n, ago(2 * DAY_MS))
  await move(db, RailName.Sepa, {
    reason: LedgerReason.PaymentSettle,
    from: sepa.holds,
    to: sepa.settlement,
    amount: 2_500n,
    at: ago(DAY_MS),
    paymentId: returned,
  })
  await move(db, RailName.Sepa, {
    reason: LedgerReason.PaymentReturn,
    from: sepa.settlement,
    to: sepa.suspense,
    amount: 2_500n,
    at: ago(2 * HOUR_MS),
    paymentId: returned,
  })

  // Failed, then returned to the sender by its case: closed.
  const sentBack = await insertPayment(db, { rail: RailName.Sepa, status: PaymentStatus.Resolved, amount: 700n })
  const sentBackCase = await insertCase(db, sentBack)
  await hold(RailName.Sepa, sentBack, 700n, ago(4 * DAY_MS))
  await move(db, RailName.Sepa, {
    reason: LedgerReason.PaymentFail,
    from: sepa.holds,
    to: sepa.suspense,
    amount: 700n,
    at: ago(3 * DAY_MS),
    paymentId: sentBack,
  })
  await move(db, RailName.Sepa, {
    reason: LedgerReason.FixReturnToSender,
    from: sepa.suspense,
    to: sepa.customer,
    amount: 700n,
    at: ago(DAY_MS),
    paymentId: sentBack,
    caseId: sentBackCase,
  })

  // Failed, then resent corrected: the fix references the new payment and the case, and the suspense is closed.
  const resent = await insertPayment(db, { rail: RailName.Sepa, status: PaymentStatus.Resolved, amount: 400n })
  const resentCase = await insertCase(db, resent)
  const resend = await insertPayment(db, { rail: RailName.Sepa, status: PaymentStatus.Created, amount: 400n })
  await hold(RailName.Sepa, resent, 400n, ago(6 * HOUR_MS))
  await move(db, RailName.Sepa, {
    reason: LedgerReason.PaymentFail,
    from: sepa.holds,
    to: sepa.suspense,
    amount: 400n,
    at: ago(5 * HOUR_MS),
    paymentId: resent,
  })
  await move(db, RailName.Sepa, {
    reason: LedgerReason.FixResendCorrected,
    from: sepa.suspense,
    to: sepa.holds,
    amount: 400n,
    at: ago(4 * HOUR_MS),
    paymentId: resend,
    caseId: resentCase,
  })

  // Settled and still settled.
  const settled = await insertPayment(db, { rail: RailName.Sepa, status: PaymentStatus.Settled, amount: 3_000n })
  await hold(RailName.Sepa, settled, 3_000n, ago(3 * HOUR_MS))
  await move(db, RailName.Sepa, {
    reason: LedgerReason.PaymentSettle,
    from: sepa.holds,
    to: sepa.settlement,
    amount: 3_000n,
    at: ago(2 * HOUR_MS),
    paymentId: settled,
  })

  // Submitted with no hold posted: holds is short by 50.
  await insertPayment(db, { rail: RailName.Sepa, status: PaymentStatus.Submitted, amount: 50n })

  // A stablecoin failure thirty minutes ago, in USDC on its own accounts.
  const usdc = await insertPayment(db, { rail: RailName.Stablecoin, status: PaymentStatus.Failed, amount: 5_000_000n })
  await hold(RailName.Stablecoin, usdc, 5_000_000n, ago(HOUR_MS))
  await move(db, RailName.Stablecoin, {
    reason: LedgerReason.PaymentFail,
    from: stable.holds,
    to: stable.suspense,
    amount: 5_000_000n,
    at: ago(30 * MINUTE_MS),
    paymentId: usdc,
  })
}

describe('ReconciliationRepository', () => {
  let reads: ReconciliationRepository

  beforeAll(async () => {
    const { db } = await databases.create()

    await seedBook(db)
    reads = new ReconciliationRepository(db)
  })

  describe('openSuspense', () => {
    it('returns one holding per payment still in suspense, aged to the given now, oldest first', async () => {
      const sepa = await reads.openSuspense(accountIdSchema.parse('suspense_sepa'), NOW)
      const stable = await reads.openSuspense(accountIdSchema.parse('suspense_stable'), NOW)

      expect({ sepa, stable }).toStrictEqual({
        sepa: [
          { amount: 1_000n, ageMs: 9 * DAY_MS },
          { amount: 2_500n, ageMs: 2 * HOUR_MS },
        ],
        stable: [{ amount: 5_000_000n, ageMs: 30 * MINUTE_MS }],
      })
    })

    it('measures ages to the now it is given, not the database clock', async () => {
      const shifted = new Date(NOW.getTime() + DAY_MS)
      const ages = (await reads.openSuspense(accountIdSchema.parse('suspense_sepa'), shifted)).map((h) => h.ageMs)

      expect(ages).toStrictEqual([10 * DAY_MS, DAY_MS + 2 * HOUR_MS])
    })

    it('returns nothing for an account without suspense', async () => {
      expect(await reads.openSuspense(accountIdSchema.parse('holds_stable'), NOW)).toStrictEqual([])
    })
  })

  describe('railSnapshot', () => {
    it('sums the rail balances and its payments per status, and reconciliation shows the missing hold', async () => {
      const accounts = railAccounts(RailName.Sepa)
      const snapshot = await reads.railSnapshot(RailName.Sepa, accounts)
      const byStatus = [...snapshot.payments].sort((a, b) => a.status.localeCompare(b.status))

      expect({ balances: snapshot.balances, payments: byStatus }).toStrictEqual({
        balances: {
          [ReconciliationCheck.Holds]: 400n,
          [ReconciliationCheck.RailSettlement]: 3_000n,
          [ReconciliationCheck.Suspense]: 3_500n,
        },
        payments: [
          { status: PaymentStatus.Created, amount: 400n, count: 1 },
          { status: PaymentStatus.Failed, amount: 1_000n, count: 1 },
          { status: PaymentStatus.Resolved, amount: 1_100n, count: 2 },
          { status: PaymentStatus.Returned, amount: 2_500n, count: 1 },
          { status: PaymentStatus.Settled, amount: 3_000n, count: 1 },
          { status: PaymentStatus.Submitted, amount: 50n, count: 1 },
        ],
      })

      expect(reconcileRail(accounts, snapshot).map((line) => [line.check, line.difference])).toStrictEqual([
        [ReconciliationCheck.Holds, -50n],
        [ReconciliationCheck.RailSettlement, 0n],
        [ReconciliationCheck.Suspense, 0n],
      ])
    })

    it('reads only the rail asked for, in its own currency', async () => {
      const accounts = railAccounts(RailName.Stablecoin)
      const snapshot = await reads.railSnapshot(RailName.Stablecoin, accounts)

      expect(snapshot).toStrictEqual({
        balances: {
          [ReconciliationCheck.Holds]: 0n,
          [ReconciliationCheck.RailSettlement]: 0n,
          [ReconciliationCheck.Suspense]: 5_000_000n,
        },
        payments: [{ status: PaymentStatus.Failed, amount: 5_000_000n, count: 1 }],
      })
    })
  })
})

/** Inserts a SEPA payment row in its final status and returns it as the payment service stores it. */
async function storedPayment(db: Database, status: PaymentStatus, amount: bigint): Promise<PaymentRecord> {
  const id = await insertPayment(db, { rail: RailName.Sepa, status, amount })
  const names = RAIL_ACCOUNTS[RailName.Sepa]

  return {
    id: paymentIdSchema.parse(id),
    rail: RailName.Sepa,
    status,
    amount: toMinorUnits(amount),
    currency: names.currency,
    debtor: { name: 'Acme GmbH', account: 'DE00000000000000000099' },
    creditor: { name: 'Hans Becker', account: 'FR1420041010050500013M02606' },
    remittanceText: 'Invoice 42',
    createdAt: NOW.toISOString(),
    idempotencyKey: id,
    debitAccountId: accountIdSchema.parse(names.customer),
  }
}

describe('reconciliation over the real posting paths', () => {
  it('ages open suspense and reconciles every line to zero after a fail, a return and a resend fix', async () => {
    const { db } = await databases.create()
    const ledger = new LedgerRepository(db)
    const poster = new PaymentPoster(ledger)
    const sepa = RAIL_ACCOUNTS[RailName.Sepa]

    await poster.load()

    const post = async (payment: PaymentRecord, steps: readonly PostingStep[]): Promise<void> => {
      for (const step of steps) await poster.post(ledger, payment, step)
    }

    // Failed on the rail: open in suspense.
    const failed = await storedPayment(db, PaymentStatus.Failed, 1_000n)
    await post(failed, [PostingStep.Hold, PostingStep.Fail])

    // Settled, then returned: open in suspense.
    const returned = await storedPayment(db, PaymentStatus.Returned, 2_500n)
    await post(returned, [PostingStep.Hold, PostingStep.Settle, PostingStep.Return])

    // Settled and still settled.
    const settled = await storedPayment(db, PaymentStatus.Settled, 3_000n)
    await post(settled, [PostingStep.Hold, PostingStep.Settle])

    // Rejected before sending: the hold is released.
    const rejected = await storedPayment(db, PaymentStatus.Rejected, 80n)
    await post(rejected, [PostingStep.Hold, PostingStep.Release])

    // Failed, then fixed with resend_corrected: the gateway's fix posting moves suspense to holds for the new payment.
    const resent = await storedPayment(db, PaymentStatus.Resolved, 400n)
    await post(resent, [PostingStep.Hold, PostingStep.Fail])
    const resentCase = await insertCase(db, resent.id)
    const resend = await storedPayment(db, PaymentStatus.Submitted, 400n)
    const fixture = evidenceFixture()
    const evidence: EvidenceBundle = {
      ...fixture,
      payment: { ...fixture.payment, id: resent.id, amount: resent.amount },
      debtorAccount: { ...fixture.debtorAccount, accountId: accountIdSchema.parse(sepa.customer) },
    }
    const fix = planFixPosting(FixAction.ResendCorrected, evidence, {
      suspense: accountIdSchema.parse(sepa.suspense),
      holds: accountIdSchema.parse(sepa.holds),
    })
    if (!fix) throw new Error('resend_corrected posts a fix')

    await ledger.post({
      entries: fix.entries,
      idempotencyKey: LedgerKey.proposalPost(proposalIdSchema.parse(`proposal-${resent.id}`)),
      reason: fix.reason,
      reference: { paymentId: resend.id, caseId: caseIdSchema.parse(resentCase) },
    })

    const reads = new ReconciliationRepository(db)
    const accounts = railAccounts(RailName.Sepa)
    const lines = reconcileRail(accounts, await reads.railSnapshot(RailName.Sepa, accounts))

    expect(lines.map((line) => [line.check, line.ledgerBalance, line.paymentTotal, line.difference])).toStrictEqual([
      [ReconciliationCheck.Holds, 400n, 400n, 0n],
      [ReconciliationCheck.RailSettlement, 3_000n, 3_000n, 0n],
      [ReconciliationCheck.Suspense, 3_500n, 3_500n, 0n],
    ])

    const databaseNow = (await sql<{ now: Date }>`select now() as now`.execute(db)).rows[0]?.now ?? NOW
    const suspense = accountIdSchema.parse(sepa.suspense)
    const amountsByBucket = async (now: Date): Promise<(readonly [string, number, bigint])[]> =>
      bucketSuspenseByAge(await reads.openSuspense(suspense, now))
        .filter((bucket) => bucket.count > 0)
        .map((bucket) => [bucket.bucket, bucket.count, bucket.amount] as const)

    expect({
      inTwoHours: await amountsByBucket(new Date(databaseNow.getTime() + 2 * HOUR_MS)),
      inEightDays: await amountsByBucket(new Date(databaseNow.getTime() + 8 * DAY_MS)),
    }).toStrictEqual({
      inTwoHours: [[SuspenseAgeBucket.OneHourToOneDay, 2, 3_500n]],
      inEightDays: [[SuspenseAgeBucket.OverSevenDays, 2, 3_500n]],
    })
  })
})
