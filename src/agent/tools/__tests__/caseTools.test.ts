import { describe, expect, it } from 'vitest'

import { loadEvalFixtures } from '../../../evals/fixtures'
import { buildTokenMap, tokenizeEvidence } from '../../../pseudonym'
import { MockChainReader } from '../../../testing/mocks/mockChainReader'
import { fixtureEvidence } from '../../__tests__/agentTestSupport'
import { AgentToolbox } from '../agentToolbox'
import { createCaseTools } from '../caseTools'
import type { EvidenceBundle } from '../../../types'
import type { ChainReader } from '../chainReader'
import type { LlmToolUse } from '../../llmClient'

/** Words that would mean a tool changes something. */
const WRITE_WORDS = /post|write|update|submit|approve|resend|return|create|delete|insert|send|propose|escalate|move/

function toolboxFor(evidence: EvidenceBundle, chain: ChainReader = new MockChainReader()): AgentToolbox {
  const tokens = buildTokenMap(evidence)
  const tokenized = tokenizeEvidence(evidence, tokens)
  return new AgentToolbox(createCaseTools({ real: evidence, tokenized, tokens }, chain))
}

async function call(toolbox: AgentToolbox, name: string, input: unknown): Promise<{ isError: boolean; body: unknown }> {
  const use: LlmToolUse = { type: 'llmToolUse', id: 'u1', name, input }
  const result = await toolbox.run(use)
  return { isError: result.isError, body: result.isError ? result.content : JSON.parse(result.content) }
}

describe('case tools', () => {
  describe('the tool list', () => {
    it('holds a small set of read-only tools, none of which writes', () => {
      const names = toolboxFor(fixtureEvidence('m01'))
        .definitions()
        .map((definition) => definition.name)

      expect(names).toStrictEqual([
        'compare_names',
        'validate_iban',
        'check_chain_tx',
        'lookup_prior_payments',
        'get_payment_events',
      ])
      expect(names.filter((name) => WRITE_WORDS.test(name))).toStrictEqual([])
    })

    it('changes nothing when every tool runs: the evidence stays equal and the chain is only read', async () => {
      const evidence = fixtureEvidence('m06')
      const before = structuredClone(evidence)
      const chain = new MockChainReader()
      const toolbox = toolboxFor(evidence, chain)

      await call(toolbox, 'compare_names', { nameA: '[NAME:creditor]', nameB: '[NAME:debtor]' })
      await call(toolbox, 'validate_iban', { iban: '[IBAN:creditor]' })
      await call(toolbox, 'check_chain_tx', { paymentId: evidence.payment.id })
      await call(toolbox, 'lookup_prior_payments', {})
      await call(toolbox, 'get_payment_events', {})

      expect(evidence).toStrictEqual(before)
      expect(chain.reads).toStrictEqual([evidence.payment.id])
      expect(Object.getOwnPropertyNames(MockChainReader.prototype)).toStrictEqual(['constructor', 'readTransfer'])
    })

    it('describes every tool with a JSON schema for its input', () => {
      const definitions = toolboxFor(fixtureEvidence('m01')).definitions()

      expect(definitions.map((d) => d.inputSchema['type'])).toStrictEqual(Array(5).fill('object'))
    })
  })

  describe('compare_names', () => {
    it('returns a rounded score for two name tokens', async () => {
      const toolbox = toolboxFor(fixtureEvidence('m04'))

      const same = await call(toolbox, 'compare_names', { nameA: '[NAME:creditor]', nameB: '[NAME:creditor]' })
      const different = await call(toolbox, 'compare_names', { nameA: '[NAME:creditor]', nameB: '[NAME:debtor]' })

      expect(same).toStrictEqual({ isError: false, body: { similarity: 1 } })
      expect(different.body).toMatchObject({ similarity: expect.any(Number) })
      expect((different.body as { similarity: number }).similarity).toBeLessThan(0.7)
    })
  })

  describe('validate_iban', () => {
    it('accepts a valid IBAN and reports a wrong length', async () => {
      const toolbox = toolboxFor(fixtureEvidence('m01'))

      const valid = await call(toolbox, 'validate_iban', { iban: '[IBAN:debtor]' })
      const malformed = await call(toolbox, 'validate_iban', { iban: '[ACCOUNT:creditor]' })

      expect(valid.body).toStrictEqual({
        countryCode: 'DE',
        expectedLength: 22,
        actualLength: 22,
        lengthMatchesCountry: true,
        checksumValid: true,
      })
      expect(malformed.body).toMatchObject({ countryCode: 'DE', checksumValid: false })
    })

    it('describes a wallet token as having no country', async () => {
      const toolbox = toolboxFor(fixtureEvidence('m11'))

      const result = await call(toolbox, 'validate_iban', { iban: '[WALLET:creditor]' })

      expect(result.body).toMatchObject({ checksumValid: false, lengthMatchesCountry: false })
    })
  })

  describe('check_chain_tx', () => {
    it('reports a transfer that was not found', async () => {
      const evidence = fixtureEvidence('m11')

      const result = await call(toolboxFor(evidence), 'check_chain_tx', { paymentId: evidence.payment.id })

      expect(result).toStrictEqual({ isError: false, body: { found: false } })
    })
  })

  describe('lookup_prior_payments', () => {
    it('lists tokenized prior payments and filters by creditor account token', async () => {
      const evidence = fixtureEvidence('m06')
      const toolbox = toolboxFor(evidence)

      const all = await call(toolbox, 'lookup_prior_payments', {})
      const same = await call(toolbox, 'lookup_prior_payments', { creditorAccount: '[ACCOUNT:creditor]' })
      const none = await call(toolbox, 'lookup_prior_payments', { creditorAccount: '[IBAN:debtor]' })

      const allPayments = (all.body as { payments: { id: string; creditor: { account: string } }[] }).payments
      expect(allPayments).toHaveLength(1)
      expect(allPayments[0]?.creditor.account).toBe('[ACCOUNT:creditor]')
      expect(same.body).toStrictEqual(all.body)
      expect((none.body as { payments: unknown[] }).payments).toHaveLength(0)
    })
  })

  describe('get_payment_events', () => {
    it('lists the events with their reason codes', async () => {
      const evidence = fixtureEvidence('m01')

      const result = await call(toolboxFor(evidence), 'get_payment_events', {})

      expect((result.body as { events: { reasonCode?: string }[] }).events.map((event) => event.reasonCode)).toContain(
        'AC01',
      )
    })
  })

  describe('results over every eval fixture', () => {
    it('never contain a real name, account or other identifier', async () => {
      for (const fixture of loadEvalFixtures()) {
        const evidence = fixture.evidence
        const tokens = buildTokenMap(evidence)
        const toolbox = toolboxFor(evidence)
        const tokenList = tokens.entries().map((entry) => entry.token)
        const outputs = await Promise.all([
          ...tokenList.flatMap((token) => [
            call(toolbox, 'validate_iban', { iban: token }),
            call(toolbox, 'lookup_prior_payments', { creditorAccount: token }),
            call(toolbox, 'compare_names', { nameA: token, nameB: tokenList[0] }),
          ]),
          call(toolbox, 'lookup_prior_payments', {}),
          call(toolbox, 'get_payment_events', {}),
          call(toolbox, 'check_chain_tx', { paymentId: evidence.payment.id }),
        ])

        const text = JSON.stringify(outputs).toLowerCase()
        const leaks = tokens
          .entries()
          .filter((entry) => text.includes(entry.value.toLowerCase()))
          .map((entry) => `${fixture.id} ${entry.token}`)
        expect(leaks).toStrictEqual([])
      }
    })
  })
})
