import { describe, expect, it } from 'vitest'

import type { CaseRouteOutcome, ClaimedCase } from '../../../cases/case-router.types'
import { LlmStopReason } from '../../../agent/llm/llm-client.types'
import { SepaReasonCode } from '../../../../contract/rails/reason-codes'
import type { RailInstruction } from '../../../rails/rail.types'
import type { RailEvent } from '../../../rails/rail-event.types'
import { RefusalReason } from '../../../rails/rail.types'
import { createSystemClock } from '../../../clock/clock'
import { AccountKind, LedgerReason } from '../../../../contract/ledger/ledger-enums.consts'
import { RailName } from '../../../../contract/rails/rail-types'
import {
  accountIdSchema,
  caseIdSchema,
  paymentIdSchema,
  proposalIdSchema,
} from '../../../../contract/ids/entity-ids.types'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minor-units'
import { describeCaseOpenerContract } from '../contracts/case-opener-contract'
import { describeCaseRouterContract } from '../contracts/case-router-contract'
import type { CaseRouterContractFixture } from '../contracts/case-router-contract'
import { describeClockContract } from '../contracts/clock-contract'
import { describeLedgerContract } from '../contracts/ledger-contract'
import type { LedgerContractFixture } from '../contracts/ledger-contract'
import { describeLlmClientContract } from '../contracts/llm-client-contract'
import { describeRailContract } from '../contracts/rail-contract'
import type { RailContractFixture } from '../contracts/rail-contract'
import { MockCaseOpener } from '../mock-case-opener'
import { MockCaseRouter } from '../mock-case-router'
import { MockClock } from '../mock-clock'
import { MockLedger } from '../mock-ledger'
import { MockLlmClient } from '../mock-llm-client'
import { mockTextResponse } from '../mock-text-response'
import { MockLlmScriptExhaustedError } from '../mock-llm-client.errors'
import { MockRail } from '../mock-rail'
import type { MockRailOutcome } from '../mock-rail'

function createLedgerFixture(): Promise<LedgerContractFixture> {
  const ledger = new MockLedger(new MockClock())

  const account = (id: string, name: string, currency: Currency): ReturnType<typeof accountIdSchema.parse> => {
    const accountId = accountIdSchema.parse(id)

    ledger.addAccount({ id: accountId, name, kind: AccountKind.Customer, currency })

    return accountId
  }

  return Promise.resolve({
    writer: ledger,
    reader: ledger,
    eurSource: account('a1', 'customer_eur_1', Currency.Eur),
    eurTarget: account('a2', 'holds_sepa', Currency.Eur),
    usdc: account('a3', 'customer_usdc_1', Currency.Usdc),
    caseId: caseIdSchema.parse('case-1'),
  })
}

function outcomeByPrefix(paymentId: string): MockRailOutcome {
  if (paymentId.startsWith('reject-')) return { type: 'mockReject', reasonCode: SepaReasonCode.ClosedAccount }

  if (paymentId.startsWith('refuse-')) return { type: 'mockRefuse', reason: RefusalReason.CutoffMissed }

  if (paymentId.startsWith('return-')) return { type: 'mockSettleThenReturn', reasonCode: SepaReasonCode.ClosedAccount }

  return { type: 'mockSettle' }
}

function instructionFor(paymentId: string): RailInstruction {
  return {
    paymentId: paymentIdSchema.parse(paymentId),
    amount: toMinorUnits(1_000n),
    currency: Currency.Eur,
    debtor: { name: 'Ada', account: 'DE89370400440532013000' },
    creditor: { name: 'Bob', account: 'FR1420041010050500013M02606' },
    remittanceText: 'Invoice',
  }
}

function createRailFixture(forced?: MockRailOutcome): Promise<RailContractFixture> {
  const rail = new MockRail({
    name: RailName.Sepa,
    clock: new MockClock(),
    outcome: (instruction) => forced ?? outcomeByPrefix(instruction.paymentId),
  })
  return Promise.resolve({
    rail,
    settleAll: () => rail.flush(),
    instruction: instructionFor,
    rejectedInstruction: (id) => instructionFor(`reject-${id}`),
    refusedInstruction: (id) => instructionFor(`refuse-${id}`),
    returnedInstruction: (id) => instructionFor(`return-${id}`),
  })
}

function claimedCase(caseId: string): ClaimedCase {
  return {
    caseId: caseIdSchema.parse(caseId),
    lockedBy: 'worker-1',
    attempts: 1,
    leaseExpiresAt: new Date('2026-01-01T00:03:00.000Z'),
  }
}

function createRouterFixture(): CaseRouterContractFixture {
  const router = new MockCaseRouter((claimed): CaseRouteOutcome => {
    if (claimed.caseId === 'proposed') return { type: 'caseProposed', proposalId: proposalIdSchema.parse('q1') }

    if (claimed.caseId === 'escalated') return { type: 'caseEscalated', reason: 'sanctions near-match' }

    return { type: 'caseLeaseLost' }
  })
  return {
    router,
    cases: [
      { claimed: claimedCase('proposed'), expected: 'caseProposed' },
      { claimed: claimedCase('escalated'), expected: 'caseEscalated' },
      { claimed: claimedCase('lost'), expected: 'caseLeaseLost' },
    ],
  }
}

describeLedgerContract('MockLedger', createLedgerFixture)
describeRailContract('MockRail', () => createRailFixture())
describeLlmClientContract('MockLlmClient', () => Promise.resolve(new MockLlmClient([mockTextResponse('hello')])))
describeClockContract('MockClock', () => new MockClock())
describeClockContract('system clock', createSystemClock)
describeCaseOpenerContract('MockCaseOpener', () =>
  Promise.resolve({
    opener: new MockCaseOpener(),
    failedPayments: [paymentIdSchema.parse('p1'), paymentIdSchema.parse('p2')] as const,
  }),
)
describeCaseRouterContract('MockCaseRouter', () => Promise.resolve(createRouterFixture()))

describe('MockRail', () => {
  describe('when the outcome is a rejection', () => {
    it('emits railAccepted then railRejected with the reason code', async () => {
      const f = await createRailFixture({ type: 'mockReject', reasonCode: SepaReasonCode.ClosedAccount })
      const events: RailEvent[] = []

      f.rail.subscribe((event) => events.push(event))

      await f.rail.submit(f.instruction('p1'))
      await f.settleAll()

      expect(events.map((e) => e.type)).toStrictEqual(['railAccepted', 'railRejected'])
      expect(events[1]).toMatchObject({ reasonCode: SepaReasonCode.ClosedAccount })
    })
  })

  describe('when the outcome is settle then return', () => {
    it('emits accepted, settled and returned', async () => {
      const f = await createRailFixture({ type: 'mockSettleThenReturn', reasonCode: SepaReasonCode.ClosedAccount })
      const events: RailEvent[] = []

      f.rail.subscribe((event) => events.push(event))

      await f.rail.submit(f.instruction('p1'))
      await f.settleAll()

      expect(events.map((e) => e.type)).toStrictEqual(['railAccepted', 'railSettled', 'railReturned'])
    })
  })

  describe('when the outcome is a refusal', () => {
    it('refuses and emits nothing', async () => {
      const f = await createRailFixture({ type: 'mockRefuse', reason: RefusalReason.CutoffMissed })
      const events: RailEvent[] = []

      f.rail.subscribe((event) => events.push(event))

      const result = await f.rail.submit(f.instruction('p1'))

      await f.settleAll()

      expect(result).toStrictEqual({ type: 'railRefused', reason: RefusalReason.CutoffMissed })
      expect(await f.rail.submit(f.instruction('p1'))).toStrictEqual(result)
      expect(events).toStrictEqual([])
    })
  })
})

describe('MockLlmClient', () => {
  describe('when called more often than scripted', () => {
    it('rejects and records every request', async () => {
      const client = new MockLlmClient([mockTextResponse('one')])

      const request = {
        promptVersion: 'v1',
        system: '',
        messages: [],
        tools: [],
        signal: AbortSignal.timeout(1_000),
      }

      const first = await client.complete(request)

      await expect(client.complete(request)).rejects.toThrow(MockLlmScriptExhaustedError)

      expect(first.stopReason).toBe(LlmStopReason.EndTurn)
      expect(client.requests).toHaveLength(2)
    })
  })
})

describe('MockClock', () => {
  it('moves only when advanced', () => {
    const clock = new MockClock(new Date('2026-01-01T00:00:00.000Z'))

    clock.advance(1_500)

    expect(clock.now().toISOString()).toBe('2026-01-01T00:00:01.500Z')
  })
})

describe('MockCaseRouter', () => {
  it('records the cases it routed', async () => {
    const router = new MockCaseRouter(() => ({ type: 'caseLeaseLost' }))
    const claimed = claimedCase('c1')

    await router.routeCase(claimed)

    expect(router.routed).toStrictEqual([claimed])
  })
})

describe('MockLedger', () => {
  describe('withTransaction', () => {
    it('returns itself', () => {
      const ledger = new MockLedger(new MockClock())

      expect(ledger.withTransaction({} as never)).toBe(ledger)
    })
  })

  describe('post', () => {
    it('copies the entries, so later changes to the request do not alter the ledger', async () => {
      const ledger = new MockLedger(new MockClock())
      const a = accountIdSchema.parse('a1')
      const b = accountIdSchema.parse('a2')

      ledger.addAccount({ id: a, name: 'a', kind: AccountKind.Customer, currency: Currency.Eur })
      ledger.addAccount({ id: b, name: 'b', kind: AccountKind.Customer, currency: Currency.Eur })

      const entries = [
        { accountId: a, amount: toMinorUnits(-5n), currency: Currency.Eur },
        { accountId: b, amount: toMinorUnits(5n), currency: Currency.Eur },
      ]

      const posted = await ledger.post({ entries, idempotencyKey: 'k1', reason: LedgerReason.PaymentHold })

      entries.pop()

      expect(posted.entries).toHaveLength(2)
      expect(posted.entries).not.toBe(entries)
    })
  })
})
