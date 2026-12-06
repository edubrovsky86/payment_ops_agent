import { describe, expect, it } from 'vitest'

import { loadEvalFixtures } from '../../../evals/fixtures/load-eval-fixtures'
import { buildTokenMap } from '../../../pseudonym/build-token-map'
import { tokenizeEvidence } from '../../../pseudonym/tokenize-evidence'
import { MockChainReader } from '../../../testing/mocks/mock-chain-reader'
import { fixtureEvidence } from '../../__tests__/agent-test-support'
import { AgentToolbox, MAX_TOOL_RESULT_CHARS } from '../agent-toolbox'
import { createCaseTools } from '../case-tools/case-tools'
import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'
import type { ChainReader } from '../chain-reader'
import type { LlmToolUse } from '../../llm/llm-client.types'

const TEST_TIMEOUT_MS = 5_000
const MIN_NAME_WORD_LENGTH = 4
const UNKNOWN_TOKEN_TEXT = 'That is not a token of this case. Copy tokens exactly as written in the evidence.'

/** Words that would mean a tool changes something. */
const WRITE_WORDS = /post|write|update|submit|approve|resend|return|create|delete|insert|send|propose|escalate|move/

function toolboxFor(evidence: EvidenceBundle, chain: ChainReader = new MockChainReader()): AgentToolbox {
  const tokens = buildTokenMap(evidence)
  const tokenized = tokenizeEvidence(evidence, tokens)

  return new AgentToolbox(createCaseTools({ real: evidence, tokenized, tokens }, chain))
}

async function call(toolbox: AgentToolbox, name: string, input: unknown): Promise<{ isError: boolean; body: unknown }> {
  const use: LlmToolUse = { type: 'llmToolUse', id: 'u1', name, input }
  const result = await toolbox.run(use, AbortSignal.timeout(TEST_TIMEOUT_MS))

  return { isError: result.isError, body: result.isError ? result.content : JSON.parse(result.content) }
}

/** Whole values, plus each word of a name that is long enough not to match ordinary words of a result. */
function fragmentsOf(kind: string, value: string): string[] {
  const whole = value.toLowerCase()

  if (kind !== 'NAME') return [whole]

  return [whole, ...whole.split(/[^a-z]+/).filter((word) => word.length >= MIN_NAME_WORD_LENGTH)]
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
        'lookup_address',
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
      await call(toolbox, 'lookup_address', { address: '[ACCOUNT:creditor]' })
      await call(toolbox, 'lookup_prior_payments', {})
      await call(toolbox, 'get_payment_events', {})

      expect(evidence).toStrictEqual(before)
      expect(chain.reads).toStrictEqual([evidence.payment.id])
      expect(Object.getOwnPropertyNames(MockChainReader.prototype)).toStrictEqual([
        'constructor',
        'readTransfer',
        'networksOf',
      ])
    })

    it('describes every tool with a JSON schema for its input', () => {
      const definitions = toolboxFor(fixtureEvidence('m01')).definitions()

      expect(definitions.map((d) => d.inputSchema['type'])).toStrictEqual(Array(6).fill('object'))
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

      expect(await call(toolbox, 'compare_names', { nameA: '[NAME:creditor]', nameB: '[IBAN:debtor]' })).toStrictEqual({
        isError: true,
        body: UNKNOWN_TOKEN_TEXT,
      })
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

    it('refuses tokens that are not IBANs or accounts, as unknown tokens', async () => {
      const toolbox = toolboxFor(fixtureEvidence('m11'))

      const wallet = await call(toolbox, 'validate_iban', { iban: '[WALLET:creditor]' })
      const name = await call(toolbox, 'validate_iban', { iban: '[NAME:creditor]' })

      expect(wallet).toStrictEqual({ isError: true, body: UNKNOWN_TOKEN_TEXT })
      expect(name).toStrictEqual({ isError: true, body: UNKNOWN_TOKEN_TEXT })
    })
  })

  describe('check_chain_tx', () => {
    it('reports a transfer that was not found', async () => {
      const evidence = fixtureEvidence('m11')

      const result = await call(toolboxFor(evidence), 'check_chain_tx', { paymentId: evidence.payment.id })

      expect(result).toStrictEqual({ isError: false, body: { found: false } })
    })

    it('leaves out the confirmations when the reader does not know them', async () => {
      const evidence = fixtureEvidence('m11')
      const chain = new MockChainReader({ [evidence.payment.id]: { network: 'ethereum', final: false } })

      const result = await call(toolboxFor(evidence, chain), 'check_chain_tx', { paymentId: evidence.payment.id })

      expect(result.body).toStrictEqual({ found: true, network: 'ethereum', final: false, confirmationsRequired: 3 })
    })
  })

  describe('lookup_address', () => {
    it('resolves a wallet token server-side and returns only the networks the address exists on', async () => {
      const evidence = fixtureEvidence('m11')
      const chain = new MockChainReader({}, { base: [evidence.payment.creditor.account.toUpperCase()] })
      const toolbox = toolboxFor(evidence, chain)

      const result = await call(toolbox, 'lookup_address', { address: '[WALLET:creditor]' })

      expect(result).toStrictEqual({ isError: false, body: { networks: ['base'] } })
      expect(chain.addressLookups).toStrictEqual([evidence.payment.creditor.account])
    })

    it('returns no network for an address the chain has no record of', async () => {
      const result = await call(toolboxFor(fixtureEvidence('m11')), 'lookup_address', { address: '[WALLET:creditor]' })

      expect(result).toStrictEqual({ isError: false, body: { networks: [] } })
    })

    it('refuses a raw address, an unknown token and a token of another kind, without asking the chain', async () => {
      const evidence = fixtureEvidence('m11')
      const chain = new MockChainReader()
      const toolbox = toolboxFor(evidence, chain)

      const outputs = await Promise.all([
        call(toolbox, 'lookup_address', { address: evidence.payment.creditor.account }),
        call(toolbox, 'lookup_address', { address: '[WALLET:nobody]' }),
        call(toolbox, 'lookup_address', { address: '[NAME:creditor]' }),
      ])

      expect(outputs).toStrictEqual(Array(3).fill({ isError: true, body: UNKNOWN_TOKEN_TEXT }))
      expect(chain.addressLookups).toStrictEqual([])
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

  describe('a tool that does not finish', () => {
    it('becomes an error result when the run aborts', async () => {
      const evidence = fixtureEvidence('m11')
      const hanging: ChainReader = {
        readTransfer: () => new Promise(() => undefined),
        networksOf: () => new Promise(() => undefined),
      }
      const controller = new AbortController()
      const toolbox = toolboxFor(evidence, hanging)

      const use: LlmToolUse = {
        type: 'llmToolUse',
        id: 'u1',
        name: 'check_chain_tx',
        input: { paymentId: evidence.payment.id },
      }

      const pending = toolbox.run(use, controller.signal)

      controller.abort()

      expect(await pending).toStrictEqual({
        type: 'llmToolResult',
        toolUseId: 'u1',
        content: 'The run timed out before the tool finished.',
        isError: true,
      })
    })

    it('does not start when the run has already aborted', async () => {
      const chain = new MockChainReader()
      const evidence = fixtureEvidence('m11')

      const use: LlmToolUse = {
        type: 'llmToolUse',
        id: 'u1',
        name: 'check_chain_tx',
        input: { paymentId: evidence.payment.id },
      }

      const result = await toolboxFor(evidence, chain).run(use, AbortSignal.abort())

      expect(result.isError).toBe(true)
    })
  })

  describe('a result that is too long', () => {
    it('is cut and marked', async () => {
      const evidence = fixtureEvidence('m01')

      const long: ChainReader = {
        readTransfer: () =>
          Promise.resolve({ network: 'x'.repeat(MAX_TOOL_RESULT_CHARS), confirmations: 1, final: false }),
        networksOf: () => Promise.resolve([]),
      }

      const result = await toolboxFor(evidence, long).run(
        { type: 'llmToolUse', id: 'u1', name: 'check_chain_tx', input: { paymentId: evidence.payment.id } },
        AbortSignal.timeout(TEST_TIMEOUT_MS),
      )

      expect(result.content).toHaveLength(MAX_TOOL_RESULT_CHARS + '[TRUNCATED]'.length)
      expect(result.content.endsWith('[TRUNCATED]')).toBe(true)
    })
  })

  describe('every tool with every token of every eval fixture', () => {
    it('never shows a real value or a word of a real name', async () => {
      for (const fixture of loadEvalFixtures()) {
        const evidence = fixture.evidence
        const tokens = buildTokenMap(evidence)
        const toolbox = toolboxFor(evidence)
        const tokenList = tokens.entries().map((entry) => entry.token)

        const outputs = await Promise.all([
          ...tokenList.flatMap((token) => [
            call(toolbox, 'validate_iban', { iban: token }),
            call(toolbox, 'lookup_prior_payments', { creditorAccount: token }),
            call(toolbox, 'lookup_address', { address: token }),
            ...tokenList.map((other) => call(toolbox, 'compare_names', { nameA: token, nameB: other })),
          ]),
          call(toolbox, 'lookup_prior_payments', {}),
          call(toolbox, 'get_payment_events', {}),
          call(toolbox, 'check_chain_tx', { paymentId: evidence.payment.id }),
        ])

        const text = JSON.stringify(outputs).toLowerCase()
        const fragments = tokens.entries().flatMap((entry) => fragmentsOf(entry.kind, entry.value))

        const leaks = fragments
          .filter((fragment) => text.includes(fragment))
          .map((fragment) => `${fixture.id}: ${fragment}`)

        expect(leaks).toStrictEqual([])
      }
    })
  })
})
