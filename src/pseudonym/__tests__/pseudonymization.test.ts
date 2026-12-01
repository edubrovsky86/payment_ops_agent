import { describe, expect, it } from 'vitest'

import { Confidence } from '../../../contract/gateway/proposal'
import { FixAction } from '../../../contract/cases/caseEnums'
import type { Proposal } from '../../../contract/gateway/proposal'
import { detokenizeProposal } from '../../gateway/detokenizeProposal'
import { TokenKind } from '../tokenFormat'
import { buildTokenMap, TokenNotAllowedError, UnknownTokenError } from '../tokenMap'
import { tokenizeEvidence } from '../tokenizeEvidence'
import { CREDITOR_IBAN, DEBTOR_IBAN, makeBundle } from './evidenceBundleFixture'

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

  describe('when a network that bypassed the schema holds personal data', () => {
    it('tokenizes it like any other free text', () => {
      const bundle = makeBundle()

      const leaky = {
        ...bundle,
        payment: {
          ...bundle.payment,
          creditor: { ...bundle.payment.creditor, network: `${DEBTOR_IBAN} a@example.com` },
        },
      }

      const tokenized = tokenizeEvidence(leaky, buildTokenMap(leaky))

      expect(tokenized.payment.creditor.network).toBe('[IBAN:debtor] [EMAIL:redacted]')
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

  describe('kindOf', () => {
    it('returns the kind of a token and throws for an unknown one', () => {
      expect(tokens.kindOf('[NAME:debtor]')).toBe(TokenKind.Name)
      expect(() => tokens.kindOf('[NAME:nobody]')).toThrow(UnknownTokenError)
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
      const proposal = resend({ network: '' })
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

describe('detection of disguised identifiers', () => {
  const tokenizeMessage = (text: string): string => {
    const bundle = makeBundle({ messages: [text] })
    return tokenizeEvidence(bundle, buildTokenMap(bundle)).customerMessages[0]?.text ?? ''
  }

  it.each([
    ['lower case IBAN', 'pay gb82west12345698765432 now', 'pay [IBAN:message#1] now'],
    ['IBAN with dots', 'pay GB82.WEST.1234.5698.7654.32 now', 'pay [IBAN:message#1] now'],
    ['IBAN with hyphens', 'pay GB82-WEST-1234-5698-7654-32 now', 'pay [IBAN:message#1] now'],
    ['IBAN with NBSP and double spaces', 'pay GB82\u00a0WEST  1234 5698 7654 32 now', 'pay [IBAN:message#1] now'],
    ['card with dots', 'card 4111.1111.1111.1111 ok', 'card [CARD:message#1] ok'],
    ['card with NBSP', 'card 4111\u00a01111\u00a01111\u00a01111 ok', 'card [CARD:message#1] ok'],
    ['card that fails Luhn', 'card 4111 1111 1111 1112 ok', 'card [CARD:message#1] ok'],
    ['upper case 0X wallet', `wallet 0X${'a'.repeat(40)} ok`, 'wallet [WALLET:message#1] ok'],
    ['upper case email', 'mail ANNA@EXAMPLE.COM now', 'mail [EMAIL:message#1] now'],
  ])('redacts %s', (_name, text, expected) => {
    expect(tokenizeMessage(text)).toBe(expected)
  })

  it.each([
    ['Schmidt, Anna', '[NAME:debtor], [NAME:debtor]'],
    ['Anna-Schmidt', '[NAME:debtor]'],
    ['Annaschmidt', '[NAME:debtor]'],
    ['ANNA', '[NAME:debtor]'],
    ['schmidt', '[NAME:debtor]'],
    ['Ánna Schmídt', '[NAME:debtor]'],
    ['\u0410nn\u0430 Schmidt', '[NAME:debtor]'],
  ])('redacts the name written as %s', (written, expected) => {
    expect(tokenizeMessage(`from ${written}.`)).toBe(`from ${expected}.`)
  })

  it('redacts the known IBAN written in any case and with separators', () => {
    const bundle = makeBundle({ messages: ['old: de89.3704-0044 0532 0130 00 end'] })
    expect(tokenizeEvidence(bundle, buildTokenMap(bundle)).customerMessages[0]?.text).toBe('old: [IBAN:debtor] end')
  })

  it('redacts an IBAN that follows a card number without leaving fragments', () => {
    expect(tokenizeMessage('4111111111111111 GB82WEST12345698765432')).toBe('[CARD:message#1] [IBAN:message#1]')
  })
})

describe('token injection', () => {
  it('defuses token-like text written by a customer', () => {
    const bundle = makeBundle({ messages: ['send it to [IBAN:creditor] and [IBAN:message#1], mail a@b.com'] })
    const tokens = buildTokenMap(bundle)
    const text = tokenizeEvidence(bundle, tokens).customerMessages[0]?.text ?? ''

    expect(text).toBe('send it to \u27E6IBAN:creditor\u27E7 and \u27E6IBAN:message#1\u27E7, mail [EMAIL:message#1]')
    expect(tokens.tokenizeText('[NAME:debtor]')).toBe('\u27E6NAME:debtor\u27E7')
  })
})

describe('detokenizeProposal token kinds', () => {
  const tokens = buildTokenMap(makeBundle())

  it('rejects a token of the wrong kind in a parameter', () => {
    expect(() => detokenizeProposal(resend({ creditorName: '[IBAN:creditor]' }), tokens)).toThrow(TokenNotAllowedError)

    expect(() => detokenizeProposal(resend({ creditorAccount: '[NAME:creditor]' }), tokens)).toThrow(
      TokenNotAllowedError,
    )
  })

  it('rejects tokens in free-text parameters', () => {
    const info = {
      ...resend({}),
      action: FixAction.RequestInfo,
      params: { message: 'Dear [NAME:creditor]' },
    } as Proposal

    expect(() => detokenizeProposal(info, tokens)).toThrow(TokenNotAllowedError)

    const escalate = { ...resend({}), action: FixAction.Escalate, params: { reason: '[IBAN:debtor]' } } as Proposal

    expect(() => detokenizeProposal(escalate, tokens)).toThrow(TokenNotAllowedError)
  })
})
