import { randomUUID } from 'node:crypto'

import { sql } from 'kysely'
import { afterAll, describe, expect, it } from 'vitest'

import { databases } from './gateway-harness'
import {
  CUSTOMER,
  createReversalHarness,
  fundCustomer,
  insertOpenRequest,
  openRequest,
  reversalsOf,
} from './reversal-harness'
import { ANA, BEN, CY } from './gateway-harness'

import { LedgerReason } from '../../../contract/ledger/ledger-enums.consts'
import { accountIdSchema } from '../../../contract/ids/entity-ids.types'
import { Currency } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minor-units'

import type { Harness } from './gateway-harness'
import type { ReversalRequestId } from '../../../contract/ids/entity-ids.types'

afterAll(() => databases.dropAll())

/** Inserts a ledger transaction row with plain SQL, past every application check. */
function insertTransaction(harness: Harness, row: { readonly reason: string; readonly reversesId: string | null }) {
  return harness.db
    .insertInto('ledger_transactions')
    .values({ idempotency_key: randomUUID(), reason: row.reason, reverses_id: row.reversesId })
    .execute()
}

function insertDecision(
  harness: Harness,
  decision: {
    readonly requestId: ReversalRequestId
    readonly reviewer: string
    readonly decision: string
    readonly note?: string
  },
) {
  return harness.db
    .insertInto('reversal_approvals')
    .values({
      id: randomUUID(),
      request_id: decision.requestId,
      reviewer: decision.reviewer,
      decision: decision.decision,
      note: decision.note ?? null,
    })
    .execute()
}

describe('reversal rules in the database', () => {
  describe('ledger_transactions', () => {
    it('rejects a reversal without a target and a target on another reason, naming the constraint', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)

      await expect(insertTransaction(h, { reason: 'reversal', reversesId: null })).rejects.toThrow(
        'reversal_has_target',
      )
      await expect(insertTransaction(h, { reason: 'funding', reversesId: fundingId })).rejects.toThrow(
        'target_only_on_reversal',
      )
    })
  })

  describe('reversal_requests', () => {
    it('takes a request only for a manual (funding) posting', async () => {
      const h = await createReversalHarness()
      await fundCustomer(h)
      const hold = await h.ledger.post({
        idempotencyKey: randomUUID(),
        reason: LedgerReason.PaymentHold,
        entries: [
          { accountId: accountIdSchema.parse(CUSTOMER), amount: toMinorUnits(-1n), currency: Currency.Eur },
          { accountId: accountIdSchema.parse('holds_sepa'), amount: toMinorUnits(1n), currency: Currency.Eur },
        ],
      })
      await expect(insertOpenRequest(h, hold.id, 'Ana')).rejects.toThrow('is not a manual posting')
    })

    it('allows one open request per transaction', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)

      await insertOpenRequest(h, fundingId, 'Ana')

      await expect(insertOpenRequest(h, fundingId, 'Ben')).rejects.toThrow('reversal_requests_one_open_per_transaction')
    })

    it('only closes an open request, keeps what it was opened with and never deletes it', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const requestId = await insertOpenRequest(h, fundingId, 'Ana')
      const update = (values: Record<string, unknown>) =>
        h.db.updateTable('reversal_requests').set(values).where('id', '=', requestId).execute()

      await expect(update({ reason: 'Another reason' })).rejects.toThrow('cannot change from open to open')
      await expect(update({ status: 'posted', reversal_id: null, decided_at: sql`now()` })).rejects.toThrow(
        'cannot change from open to posted',
      )
      await expect(update({ status: 'rejected' })).rejects.toThrow('reversal_requests_decided_when_closed')
      await expect(h.db.deleteFrom('reversal_requests').where('id', '=', requestId).execute()).rejects.toThrow(
        'append-only',
      )

      await update({ status: 'rejected', decided_at: sql`now()` })

      await expect(update({ status: 'open', decided_at: null })).rejects.toThrow('cannot change from rejected to open')
    })

    it('stores a posted request only with its reversal', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const id = randomUUID()

      await expect(
        h.db
          .insertInto('reversal_requests')
          .values({
            id,
            idempotency_key: id,
            transaction_id: fundingId,
            requested_by: 'Ana',
            reason: 'Wrong account',
            status: 'posted',
            decided_at: sql`now()`,
          })
          .execute(),
      ).rejects.toThrow('reversal_requests_posted_has_reversal')
    })

    it('marks a request posted only with a reversal of its own transaction', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const otherId = await fundCustomer(h)
      const requestId = await openRequest(h, otherId, ANA)

      await h.desk.approve({ requestId, reviewer: BEN })
      await h.desk.approve({ requestId, reviewer: CY })

      const [otherReversal] = await reversalsOf(h, otherId)
      const strayId = await insertOpenRequest(h, fundingId, 'Ana')

      await expect(
        h.db
          .updateTable('reversal_requests')
          .set({ status: 'posted', reversal_id: otherReversal?.id ?? null, decided_at: sql`now()` })
          .where('id', '=', strayId)
          .execute(),
      ).rejects.toThrow('cannot change from open to posted')
    })
  })

  describe('reversal_approvals', () => {
    it('refuses the requester as approver, a second decision, a rejection without a note and any change', async () => {
      const h = await createReversalHarness()
      const fundingId = await fundCustomer(h)
      const requestId = await insertOpenRequest(h, fundingId, 'Ana')

      await expect(insertDecision(h, { requestId, reviewer: ' ANA', decision: 'approve' })).rejects.toThrow(
        'cannot approve',
      )
      await expect(insertDecision(h, { requestId, reviewer: 'Ben', decision: 'reject', note: ' ' })).rejects.toThrow(
        'reversal_approvals_reject_has_note',
      )

      await insertDecision(h, { requestId, reviewer: 'Ben', decision: 'approve' })

      await expect(insertDecision(h, { requestId, reviewer: 'Ben', decision: 'approve' })).rejects.toThrow(
        'duplicate key',
      )
      await expect(h.db.updateTable('reversal_approvals').set({ note: 'later' }).execute()).rejects.toThrow(
        'append-only',
      )
      await expect(h.db.deleteFrom('reversal_approvals').execute()).rejects.toThrow('append-only')
    })
  })
})
