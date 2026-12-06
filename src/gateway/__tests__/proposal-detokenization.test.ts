import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { evidenceFixture, CREDITOR_IBAN } from './evidence-fixture'
import { detokenizeProposal } from '../proposal-detokenization/detokenize-proposal'
import { withRealValues } from '../proposal-detokenization/proposal-detokenization'
import { buildTokenMap } from '../../pseudonym/build-token-map'
import { TokenNotAllowedError, UnknownTokenError } from '../../pseudonym/token-map.errors'
import { makeBundle } from '../../pseudonym/__tests__/evidence-bundle-fixture'
import { iban, personName } from '../../pseudonym/__tests__/identifier-generators'
import { FixAction } from '../../../contract/cases/case-enums.consts'
import { Confidence, ProposalSource, proposalSchema } from '../../../contract/gateway/proposal.types'

import type { Proposal } from '../../../contract/gateway/proposal.types'

/** Property runs generate many cases; slow CI runners need more than Vitest's 5 s default. */
const PROPERTY_TEST_TIMEOUT_MS = 30_000

function resend(params: Record<string, string>) {
  return proposalSchema.parse({
    action: 'resend_corrected',
    params,
    confidence: 'high',
    reasoning: 'r',
    evidenceRefs: [],
  })
}

/** A resend that skips the schema, so a test can hand `detokenizeProposal` parameters the schema would refuse. */
function rawResend(params: Record<string, string>): Proposal {
  return {
    action: FixAction.ResendCorrected,
    params,
    confidence: Confidence.High,
    reasoning: 'Typo in creditor IBAN',
    evidenceRefs: ['payment'],
  }
}

describe('withRealValues', () => {
  describe('when the agent wrote tokens', () => {
    it('restores the real values', () => {
      const result = withRealValues(
        resend({ creditorAccount: '[IBAN:creditor]' }),
        ProposalSource.Agent,
        evidenceFixture(),
      )

      expect(result).toStrictEqual({
        type: 'proposalWithRealValues',
        proposal: resend({ creditorAccount: CREDITOR_IBAN }),
      })
    })

    it.each([
      ['an unknown token', { creditorAccount: '[IBAN:nobody]' }],
      ['a token in a parameter that takes none', { creditorName: '[IBAN:creditor]' }],
    ])('reports %s', (_name, params) => {
      expect(withRealValues(resend(params), ProposalSource.Agent, evidenceFixture())).toMatchObject({
        type: 'detokenizeFailure',
      })
    })
  })

  describe('when the agent names a network', () => {
    it('accepts a known network', () => {
      const result = withRealValues(resend({ network: 'base' }), ProposalSource.Agent, evidenceFixture())

      expect(result.type).toBe('proposalWithRealValues')
    })

    it.each(['solana', '0xdeadbeef', 'Base'])('blocks %s as an unknown network', (network) => {
      const result = withRealValues(resend({ network }), ProposalSource.Agent, evidenceFixture())

      expect(result).toStrictEqual({
        type: 'detokenizeFailure',
        reason: 'Agent parameter network is not a known network',
      })
    })

    it('lets a reviewer write any network', () => {
      const result = withRealValues(resend({ network: 'solana' }), ProposalSource.Human, evidenceFixture())

      expect(result.type).toBe('proposalWithRealValues')
    })
  })

  describe('when rules or a reviewer wrote the proposal', () => {
    it('passes it through untouched', () => {
      const proposal = resend({ creditorName: '[NAME:creditor]' })

      expect(withRealValues(proposal, ProposalSource.Human, evidenceFixture())).toStrictEqual({
        type: 'proposalWithRealValues',
        proposal,
      })
    })
  })
})

describe('detokenizeProposal', () => {
  const tokens = buildTokenMap(makeBundle({ messages: ['new IBAN GB82 WEST 1234 5698 7654 32'] }))

  describe('when parameters hold known tokens', () => {
    it('restores the real values', () => {
      const result = detokenizeProposal(
        rawResend({ creditorName: '[NAME:creditor]', creditorAccount: '[IBAN:message#1]' }),
        tokens,
      )

      expect(result.params).toStrictEqual({ creditorName: 'Jean Dupont', creditorAccount: 'GB82WEST12345698765432' })
    })
  })

  describe('when a parameter holds an unknown token', () => {
    it('throws', () => {
      expect(() => detokenizeProposal(rawResend({ creditorAccount: '[IBAN:message#9]' }), tokens)).toThrow(
        UnknownTokenError,
      )
    })
  })

  describe('when the restored proposal is invalid', () => {
    it('throws a validation error', () => {
      const proposal = rawResend({ network: '' })
      expect(() => detokenizeProposal(proposal, tokens)).toThrow('Detokenized proposal is invalid')
    })
  })

  describe('token kinds', () => {
    const plainTokens = buildTokenMap(makeBundle())

    it('rejects a token of the wrong kind in a parameter', () => {
      expect(() => detokenizeProposal(rawResend({ creditorName: '[IBAN:creditor]' }), plainTokens)).toThrow(
        TokenNotAllowedError,
      )

      expect(() => detokenizeProposal(rawResend({ creditorAccount: '[NAME:creditor]' }), plainTokens)).toThrow(
        TokenNotAllowedError,
      )
    })

    it('rejects tokens in free-text parameters', () => {
      const info = {
        ...rawResend({}),
        action: FixAction.RequestInfo,
        params: { message: 'Dear [NAME:creditor]' },
      } as Proposal

      expect(() => detokenizeProposal(info, plainTokens)).toThrow(TokenNotAllowedError)

      const escalate = { ...rawResend({}), action: FixAction.Escalate, params: { reason: '[IBAN:debtor]' } } as Proposal

      expect(() => detokenizeProposal(escalate, plainTokens)).toThrow(TokenNotAllowedError)
    })
  })

  describe('parameter names', () => {
    it.each(['constructor', '__proto__', 'toString'])('treats %s like any other free parameter', (name) => {
      const params = JSON.parse(`{"${name}": "[NAME:debtor]"}`) as Record<string, string>

      const proposal = {
        action: FixAction.Escalate,
        params,
        confidence: Confidence.Low,
        reasoning: 'r',
        evidenceRefs: [],
      } as unknown as Proposal

      expect(() => detokenizeProposal(proposal, buildTokenMap(makeBundle()))).toThrow(TokenNotAllowedError)
    })
  })

  describe('properties', { timeout: PROPERTY_TEST_TIMEOUT_MS }, () => {
    it('restores the real values of any names and IBANs', () => {
      fc.assert(
        fc.property(fc.tuple(personName, iban, iban), ([creditor, creditorIban, newIban]) => {
          const name = `${creditor.first} ${creditor.last}`

          const bundle = makeBundle({
            creditor: { name, account: creditorIban },
            messages: [`new account ${newIban}`],
          })

          const tokens = buildTokenMap(bundle)

          const proposal: Proposal = {
            action: FixAction.ResendCorrected,
            params: { creditorName: '[NAME:creditor]', creditorAccount: '[IBAN:message#1]' },
            confidence: Confidence.High,
            reasoning: 'r',
            evidenceRefs: [],
          }

          expect(detokenizeProposal(proposal, tokens).params).toStrictEqual({
            creditorName: name,
            creditorAccount: newIban,
          })
        }),
      )
    })
  })
})
