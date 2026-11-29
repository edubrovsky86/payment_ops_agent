import { describe, expect, it } from 'vitest'

import { LlmStopReason } from '../../../agent/types'
import { SepaReasonCode } from '../../../rails/reason-codes'
import type { RailEvent, RailInstruction } from '../../../rails/types'
import { RefusalReason } from '../../../rails/types'
import { createSystemClock } from '../../../types/clock'
import { AccountKind, RailName } from '../../../types/constants'
import { accountIdSchema, caseIdSchema, paymentIdSchema } from '../../../types/ids'
import { Currency, toMinorUnits } from '../../../types/money'
import { describeCaseOpenerContract, describeCaseRouterContract } from '../contracts/case-contract'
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
import { MockLlmClient, MockLlmScriptExhaustedError, mockTextResponse } from '../mock-llm-client'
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
  })
}

function createRailFixture(outcome: MockRailOutcome = { type: 'mockSettle' }): Promise<RailContractFixture> {
  const rail = new MockRail({ name: RailName.Sepa, clock: new MockClock(), outcome: () => outcome })
  return Promise.resolve({ rail, settleAll: () => rail.flush(), instruction: instructionFor })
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

describeLedgerContract('MockLedger', createLedgerFixture)
describeRailContract('MockRail', () => createRailFixture())
describeLlmClientContract('MockLlmClient', () => Promise.resolve(new MockLlmClient([mockTextResponse('hello')])))
describeClockContract('MockClock', () => new MockClock())
describeClockContract('system clock', createSystemClock)
describeCaseOpenerContract('MockCaseOpener', () => Promise.resolve(new MockCaseOpener()))
describeCaseRouterContract('MockCaseRouter', () =>
  Promise.resolve(new MockCaseRouter(() => ({ type: 'caseEscalated', reason: 'test' }))),
)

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
    const claimed = {
      caseId: caseIdSchema.parse('c1'),
      lockedBy: 'w1',
      attempts: 1,
      leaseExpiresAt: new Date('2026-01-01T00:03:00.000Z'),
    }

    await router.routeCase(claimed)

    expect(router.routed).toStrictEqual([claimed])
  })
})
