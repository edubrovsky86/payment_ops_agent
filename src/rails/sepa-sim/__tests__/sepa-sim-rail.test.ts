import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { paymentIdSchema } from '../../../types/ids'
import { Currency, toMinorUnits } from '../../../types/money'
import { MockClock } from '../../../testing/mocks/mock-clock'
import { describeRailContract } from '../../../testing/mocks/contracts/rail-contract'
import type { RailContractFixture } from '../../../testing/mocks/contracts/rail-contract'
import { SepaReasonCode } from '../../reason-codes'
import { RefusalReason } from '../../types'
import type { RailEvent, RailInstruction } from '../../types'
import { SepaOutcomeType } from '../constants'
import { loadScenarioFile, parseScenario } from '../scenario'
import type { SepaScenario } from '../scenario'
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
      expect(events.map((event) => event.occurredAt.getTime() - events[0]!.occurredAt.getTime())).toStrictEqual([
        0, 1_000, 6_000,
      ])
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
