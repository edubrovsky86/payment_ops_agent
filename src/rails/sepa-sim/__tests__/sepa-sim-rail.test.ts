import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { paymentIdSchema } from '../../../../contract/ids/entity-ids.types'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minor-units'
import { MockClock } from '../../../testing/mocks/mock-clock'
import { describeRailContract } from '../../../testing/mocks/contracts/rail-contract'
import type { RailContractFixture } from '../../../testing/mocks/contracts/rail-contract'
import { SepaReasonCode } from '../../../../contract/rails/reason-codes'
import { RefusalReason } from '../../rail.types'
import type { RailInstruction } from '../../rail.types'
import type { RailEvent } from '../../rail-event.types'
import { DEFAULT_RETURN_DELAY_MS, DEFAULT_SETTLE_DELAY_MS, SepaOutcomeType } from '../sepa-scenario/sepa-outcome.types'
import { loadScenarioFile } from '../sepa-scenario/load-scenario-file'
import { parseScenario } from '../sepa-scenario/sepa-scenario'
import type { SepaScenario } from '../sepa-scenario/sepa-scenario'
import { SepaSimRail } from '../sepa-sim-rail'

const SCENARIO_DIR = resolve(process.cwd(), 'scenarios/sepa')
const ADVANCE_PAST_ALL_MS = 1_000_000
const OK_ACCOUNT = 'DE-OK'
const REJECT_ACCOUNT = 'DE-REJECT'
const REFUSE_ACCOUNT = 'DE-REFUSE'
const RETURN_ACCOUNT = 'DE-RETURN'

const contractScenario: SepaScenario = parseScenario({
  name: 'contract',
  default: { type: SepaOutcomeType.Settle },
  rules: [
    {
      match: { creditorAccount: REJECT_ACCOUNT },
      outcome: { type: 'reject', reasonCode: SepaReasonCode.ClosedAccount },
    },
    { match: { creditorAccount: REFUSE_ACCOUNT }, outcome: { type: 'refuse', reason: RefusalReason.CutoffMissed } },
    {
      match: { creditorAccount: RETURN_ACCOUNT },
      outcome: { type: 'settleThenReturn', reasonCode: SepaReasonCode.ClosedAccount },
    },
  ],
})

function instructionTo(paymentId: string, creditorAccount: string): RailInstruction {
  return {
    paymentId: paymentIdSchema.parse(paymentId),
    amount: toMinorUnits(1_000n),
    currency: Currency.Eur,
    debtor: { name: 'Ada', account: 'DE89370400440532013000' },
    creditor: { name: 'Bob', account: creditorAccount },
    remittanceText: 'Invoice',
  }
}

function createFixture(scenario: SepaScenario = contractScenario): Promise<RailContractFixture> {
  const clock = new MockClock()
  const rail = new SepaSimRail({ clock, scenario })

  return Promise.resolve({
    rail,
    settleAll: async () => {
      clock.advance(ADVANCE_PAST_ALL_MS)
      await rail.deliverDue()
    },
    instruction: (id) => instructionTo(id, OK_ACCOUNT),
    rejectedInstruction: (id) => instructionTo(id, REJECT_ACCOUNT),
    refusedInstruction: (id) => instructionTo(id, REFUSE_ACCOUNT),
    returnedInstruction: (id) => instructionTo(id, RETURN_ACCOUNT),
  })
}

describeRailContract('SepaSimRail', () => createFixture())

describe('SepaSimRail', () => {
  describe('deliverDue', () => {
    it('delivers events only when the clock reaches them, with occurredAt from the clock', async () => {
      const clock = new MockClock()

      const rail = new SepaSimRail({
        clock,
        scenario: parseScenario({
          name: 't',
          default: { type: 'settleThenReturn', reasonCode: 'AC04', delayMs: 1_000, returnDelayMs: 5_000 },
          rules: [],
        }),
      })

      const events: RailEvent[] = []

      rail.subscribe((event) => events.push(event))

      await rail.submit(instructionTo('p1', OK_ACCOUNT))
      await rail.deliverDue()
      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted'])

      clock.advance(1_000)
      await rail.deliverDue()
      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled'])

      clock.advance(5_000)
      await rail.deliverDue()
      await rail.deliverDue()
      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled', 'railReturned'])
      const firstAt = events[0]?.occurredAt.getTime() ?? 0

      expect(events.map((event) => event.occurredAt.getTime() - firstAt)).toStrictEqual([0, 1_000, 6_000])
    })
  })

  describe('deliverDue with a throwing listener', () => {
    it('keeps undelivered events for the next call', async () => {
      const clock = new MockClock()
      const rail = new SepaSimRail({ clock, scenario: contractScenario })
      const events: RailEvent[] = []
      let fail = true

      rail.subscribe((event) => {
        if (fail) throw new Error('db down')
        events.push(event)
      })

      await rail.submit(instructionTo('p1', OK_ACCOUNT))
      clock.advance(ADVANCE_PAST_ALL_MS)

      await expect(rail.deliverDue()).rejects.toBeInstanceOf(AggregateError)
      fail = false
      await rail.deliverDue()

      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled'])
    })
  })

  describe('deliverDue with a poison event', () => {
    it('still delivers the other payments, then rejects with an AggregateError and retries the failed one', async () => {
      const clock = new MockClock()
      const rail = new SepaSimRail({ clock, scenario: contractScenario })
      const delivered: string[] = []
      let failP1 = true

      rail.subscribe((event) => {
        if (failP1 && event.paymentId === paymentIdSchema.parse('p1')) throw new Error('poison')
        delivered.push(event.id)
      })

      await rail.submit(instructionTo('p1', OK_ACCOUNT))
      await rail.submit(instructionTo('p2', OK_ACCOUNT))
      clock.advance(ADVANCE_PAST_ALL_MS)

      await expect(rail.deliverDue()).rejects.toBeInstanceOf(AggregateError)
      expect(delivered).toStrictEqual(['p2:accepted', 'p2:settled'])

      failP1 = false
      await rail.deliverDue()
      expect(delivered).toStrictEqual(['p2:accepted', 'p2:settled', 'p1:accepted', 'p1:settled'])
    })
  })

  describe('outcomes', () => {
    const scenario = parseScenario({
      name: 't',
      default: { type: 'settle' },
      rules: [
        { match: { creditorAccount: 'A' }, outcome: { type: 'reject', reasonCode: 'AC01' } },
        { match: { creditorAccount: 'A' }, outcome: { type: 'reject', reasonCode: 'AC04' } },
        { match: { paymentId: 'by-id' }, outcome: { type: 'reject', reasonCode: 'MS03' } },
        { match: { debtorAccount: 'DEBTOR' }, outcome: { type: 'reject', reasonCode: 'NARR' } },
      ],
    })

    it('uses the first matching rule, and matches by paymentId and debtorAccount', async () => {
      const f = await createFixture(scenario)
      const events: RailEvent[] = []

      f.rail.subscribe((event) => events.push(event))
      const byDebtor = { ...instructionTo('p3', OK_ACCOUNT), debtor: { name: 'D', account: 'DEBTOR' } }

      await f.rail.submit(instructionTo('p1', 'A'))
      await f.rail.submit(instructionTo('by-id', OK_ACCOUNT))
      await f.rail.submit(byDebtor)
      await f.settleAll()

      const codes = events.flatMap((event) => (event.type === 'railRejected' ? [event.reasonCode] : []))

      expect(codes).toStrictEqual(['AC01', 'MS03', 'NARR'])
    })

    it('applies default delays and orders settled before returned at zero delay', async () => {
      const clock = new MockClock()

      const defaults = new SepaSimRail({
        clock,
        scenario: parseScenario({ name: 'd', default: { type: 'settleThenReturn', reasonCode: 'AC04' }, rules: [] }),
      })

      const events: RailEvent[] = []

      defaults.subscribe((event) => events.push(event))
      await defaults.submit(instructionTo('p1', OK_ACCOUNT))
      clock.advance(DEFAULT_SETTLE_DELAY_MS - 1)
      await defaults.deliverDue()
      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted'])
      clock.advance(1)
      await defaults.deliverDue()
      clock.advance(DEFAULT_RETURN_DELAY_MS)
      await defaults.deliverDue()
      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled', 'railReturned'])

      const zero = new SepaSimRail({
        clock,
        scenario: parseScenario({
          name: 'z',
          default: { type: 'settleThenReturn', reasonCode: 'AC04', delayMs: 0, returnDelayMs: 0 },
          rules: [],
        }),
      })

      const zeroEvents: RailEvent[] = []

      zero.subscribe((event) => zeroEvents.push(event))
      await zero.submit(instructionTo('p2', OK_ACCOUNT))
      await zero.deliverDue()
      expect(zeroEvents.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled', 'railReturned'])
    })

    it('ignores a resubmit of the same payment with a different instruction', async () => {
      const f = await createFixture(scenario)
      const events: RailEvent[] = []

      f.rail.subscribe((event) => events.push(event))

      await f.rail.submit(instructionTo('p1', OK_ACCOUNT))
      const again = await f.rail.submit(instructionTo('p1', 'A'))

      await f.settleAll()

      expect(again).toStrictEqual({ type: 'railSubmitted' })
      expect(events.map((event) => event.type)).toStrictEqual(['railAccepted', 'railSettled'])
    })
  })

  describe('scenario files', () => {
    it('demo.json covers all 9 SEPA reason codes, the cut-off refusal and a return', async () => {
      const scenario = await loadScenarioFile(resolve(SCENARIO_DIR, 'demo.json'))

      const rejectCodes = scenario.rules.flatMap((rule) =>
        rule.outcome.type === SepaOutcomeType.Reject ? [rule.outcome.reasonCode] : [],
      )

      const outcomeTypes = scenario.rules.map((rule) => rule.outcome.type)

      expect(new Set(rejectCodes)).toStrictEqual(new Set(Object.values(SepaReasonCode)))
      expect(outcomeTypes).toContain(SepaOutcomeType.Refuse)
      expect(outcomeTypes).toContain(SepaOutcomeType.SettleThenReturn)
    })

    it('every rule of demo.json runs through the simulator', async () => {
      const scenario = await loadScenarioFile(resolve(SCENARIO_DIR, 'demo.json'))
      const f = await createFixture(scenario)
      const events: RailEvent[] = []

      f.rail.subscribe((event) => events.push(event))

      const results = await Promise.all(
        scenario.rules.map((rule, index) =>
          f.rail.submit(instructionTo(`p${index}`, rule.match.creditorAccount ?? OK_ACCOUNT)),
        ),
      )

      await f.settleAll()

      expect(results.filter((result) => result.type === 'railRefused')).toHaveLength(1)
      expect(events.filter((event) => event.type === 'railRejected')).toHaveLength(9)
      expect(events.filter((event) => event.type === 'railReturned')).toHaveLength(1)
    })

    it('all-settle.json loads', async () => {
      const scenario = await loadScenarioFile(resolve(SCENARIO_DIR, 'all-settle.json'))
      expect(scenario.default.type).toBe(SepaOutcomeType.Settle)
    })
  })

  describe('parseScenario', () => {
    it.each([
      ['an unknown reason code', { type: 'reject', reasonCode: 'ZZ99' }],
      ['a stablecoin reason code', { type: 'reject', reasonCode: 'SC_UNCONFIRMED' }],
      ['a negative delay', { type: 'settle', delayMs: -1 }],
      ['an unknown outcome', { type: 'explode' }],
    ])('rejects %s', (_label, outcome) => {
      expect(() => parseScenario({ name: 'x', default: outcome, rules: [] })).toThrow('Invalid SEPA scenario')
    })

    it.each([
      ['delayMS', { type: 'settle', delayMS: 5 }],
      ['reasoncode', { type: 'reject', reasoncode: 'AC04' }],
    ])('rejects the typo key %s', (_key, outcome) => {
      expect(() => parseScenario({ name: 'x', default: outcome, rules: [] })).toThrow('Invalid SEPA scenario')
    })

    it('rejects a rule that matches nothing in particular', () => {
      const scenario = { name: 'x', default: { type: 'settle' }, rules: [{ match: {}, outcome: { type: 'settle' } }] }
      expect(() => parseScenario(scenario)).toThrow('Invalid SEPA scenario')
    })
  })

  describe('loadScenarioFile', () => {
    it('fails on a missing file', async () => {
      await expect(loadScenarioFile(resolve(SCENARIO_DIR, 'missing.json'))).rejects.toThrow('Cannot read')
    })
  })
})
