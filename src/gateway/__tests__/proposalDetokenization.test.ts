import { describe, expect, it } from 'vitest'

import { evidenceFixture, CREDITOR_IBAN } from './evidenceFixture'
import { withRealValues } from '../proposalDetokenization'
import { ProposalSource } from '../../../contract/gateway/proposalSource'
import { proposalSchema } from '../../../contract/gateway/proposal'

function resend(params: Record<string, string>) {
  return proposalSchema.parse({
    action: 'resend_corrected',
    params,
    confidence: 'high',
    reasoning: 'r',
    evidenceRefs: [],
  })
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
