import { describe, expect, it } from 'vitest'

import { Confidence, FixAction } from '../../types'
import type { Proposal } from '../../types'
import { detokenizeProposal } from '../detokenize'
import { UnknownTokenError } from '../errors'
import { buildTokenMap } from '../token-map'
import { tokenizeEvidence } from '../tokenize'
import { CREDITOR_IBAN, DEBTOR_IBAN, makeBundle } from './bundle'

const WALLET = '0x1111111111111111111111111111111111111111'
const CARD = '4111111111111111'

function resend(params: Record<string, string>): Proposal {
  return {
    action: FixAction.ResendCorrected,
    params,
    confidence: Confidence.High,
    reasoning: 'Typo in creditor IBAN',
    evidenceRefs: ['payment'],
  }
}

describe('tokenizeEvidence', () => {
  describe('when the bundle has structured fields and free text', () => {
    const bundle = makeBundle({
      remittanceText: `Rent for Jean Dupont, pay ${CREDITOR_IBAN}`,
      messages: [
        `Hi, I am Anna Schmidt. Please use DE89 3704 0044 0532 0130 00 or mail anna@example.com.`,
        `My card ${CARD} and wallet ${WALLET}. Other IBAN GB82WEST12345698765432.`,
      ],
    })
    const tokens = buildTokenMap(bundle)
    const tokenized = tokenizeEvidence(bundle, tokens)

    it('replaces structured fields by field tokens', () => {
      expect(tokenized.payment.debtor).toStrictEqual({ name: '[NAME:debtor]', account: '[IBAN:debtor]' })
      expect(tokenized.payment.creditor).toStrictEqual({ name: '[NAME:creditor]', account: '[IBAN:creditor]' })
      expect(tokenized.debtorAccount.holderName).toBe('[NAME:debtor]')
    })

    it('replaces free text hits by known or numbered tokens', () => {
      expect(tokenized.payment.remittanceText).toBe('Rent for [NAME:creditor], pay [IBAN:creditor]')
      expect(tokenized.customerMessages.map((m) => m.text)).toStrictEqual([
        'Hi, I am [NAME:debtor]. Please use [IBAN:debtor] or mail [EMAIL:message#1].',
        'My card [CARD:message#1] and wallet [WALLET:message#1]. Other IBAN [IBAN:message#1].',
      ])
    })

    it('is a pure function of the bundle', () => {
      expect(buildTokenMap(bundle).entries()).toStrictEqual(tokens.entries())
    })

    it('keeps ids, amounts and events', () => {
      expect(tokenized.payment.amount).toBe(bundle.payment.amount)
      expect(tokenized.events).toStrictEqual(bundle.events)
    })
  })

  describe('when an account is neither IBAN nor wallet', () => {
    it('uses an ACCOUNT token', () => {
      const bundle = makeBundle({
        creditor: { name: 'Jean Dupont', account: 'ACC-9981' },
        messages: ['use acc-9981 please'],
      })
      const tokenized = tokenizeEvidence(bundle, buildTokenMap(bundle))
      expect(tokenized.payment.creditor.account).toBe('[ACCOUNT:creditor]')
      expect(tokenized.customerMessages[0]?.text).toBe('use [ACCOUNT:creditor] please')
    })
  })
})

describe('TokenMap', () => {
  const bundle = makeBundle({ messages: ['mail me: a.b@example.org'] })
  const tokens = buildTokenMap(bundle)

  describe('resolve', () => {
    it('returns the real value', () => {
      expect(tokens.resolve('[IBAN:creditor]')).toBe(CREDITOR_IBAN)
      expect(tokens.resolve('[EMAIL:message#1]')).toBe('a.b@example.org')
    })

    it('throws on an unknown token', () => {
      expect(() => tokens.resolve('[IBAN:nobody]')).toThrow(UnknownTokenError)
    })
  })

  describe('tokenizeText', () => {
    it('redacts values the case does not know', () => {
      expect(tokens.tokenizeText('pay GB82WEST12345698765432 to Jean Dupont')).toBe(
        'pay [IBAN:redacted] to [NAME:creditor]',
      )
    })
  })
})

describe('detokenizeProposal', () => {
  const tokens = buildTokenMap(makeBundle({ messages: ['new IBAN GB82 WEST 1234 5698 7654 32'] }))

  describe('when parameters hold known tokens', () => {
    it('restores the real values', () => {
      const result = detokenizeProposal(
        resend({ creditorName: '[NAME:creditor]', creditorAccount: '[IBAN:message#1]' }),
        tokens,
      )
      expect(result.params).toStrictEqual({ creditorName: 'Jean Dupont', creditorAccount: 'GB82WEST12345698765432' })
    })
  })

  describe('when a parameter holds an unknown token', () => {
    it('throws', () => {
      expect(() => detokenizeProposal(resend({ creditorAccount: '[IBAN:message#9]' }), tokens)).toThrow(
        UnknownTokenError,
      )
    })
  })

  describe('when the restored proposal is invalid', () => {
    it('throws a validation error', () => {
      const long = { action: FixAction.RequestInfo, params: { message: '[NAME:debtor]'.repeat(100) } } as const
      const proposal = { ...long, confidence: Confidence.Low, reasoning: 'r', evidenceRefs: [] } as Proposal
      expect(() => detokenizeProposal(proposal, tokens)).toThrow('Detokenized proposal is invalid')
    })
  })
})

describe('debtor iban constant', () => {
  it('is tokenized as the debtor account', () => {
    const bundle = makeBundle()
    expect(buildTokenMap(bundle).tokenFor('IBAN', DEBTOR_IBAN)).toBe('[IBAN:debtor]')
  })
})
