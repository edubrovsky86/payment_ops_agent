import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { Confidence, FixAction } from '../../types'
import type { Proposal } from '../../types'
import { detokenizeProposal } from '../detokenize'
import { buildTokenMap } from '../token-map'
import { TOKEN_PATTERN } from '../token'
import { tokenizeEvidence } from '../tokenize'
import { makeBundle } from './bundle'

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'
const word = fc
  .array(fc.constantFrom(...LETTERS), { minLength: 4, maxLength: 9 })
  .map((chars) => chars.join('').replace(/^./, (c) => c.toUpperCase()))
const fullName = fc.tuple(word, word).map(([a, b]) => `${a} ${b}`)

const email = fc.tuple(word, word).map(([a, b]) => `${a.toLowerCase()}@${b.toLowerCase()}.com`)
const wallet = fc.stringMatching(/^[0-9a-f]{40}$/).map((hex) => `0x${hex}`)
const card = fc.stringMatching(/^4[0-9]{14}$/).map((body) => body + luhnCheckDigit(body))
const iban = fc.stringMatching(/^[0-9]{18}$/).map((bban) => `DE${ibanCheckDigits(bban)}${bban}`)
const filler = fc.constantFrom('please fix', 'urgent', 'thanks', 'see invoice', 'my account is')

function luhnCheckDigit(body: string): string {
  let sum = 0
  for (let i = body.length - 1, double = true; i >= 0; i--, double = !double) {
    let d = Number(body[i])
    if (double) d = d > 4 ? d * 2 - 9 : d * 2
    sum += d
  }
  return String((10 - (sum % 10)) % 10)
}

function ibanCheckDigits(bban: string): string {
  const remainder = BigInt(`${bban}131400`) % 97n
  return String(98n - remainder).padStart(2, '0')
}

function stripTokens(text: string): string {
  return text.replace(TOKEN_PATTERN, '')
}

function requestInfo(message: string): Proposal {
  return {
    action: FixAction.RequestInfo,
    params: { message },
    confidence: Confidence.Low,
    reasoning: 'ask',
    evidenceRefs: [],
  }
}

describe('pseudonymizer properties', () => {
  const scenario = fc.record({
    debtorName: fullName,
    creditorName: fullName,
    debtorIban: iban,
    creditorIban: iban,
    messageEmail: email,
    messageWallet: wallet,
    messageCard: card,
    messageIban: iban,
    fill: filler,
  })

  it('no IBAN, name, email, wallet address or card number survives tokenizing, and detokenizing restores them', () => {
    fc.assert(
      fc.property(scenario, (s) => {
        const message = `${s.fill} ${s.messageEmail} ${s.messageWallet} ${s.messageCard} ${s.messageIban} ${s.debtorName}`
        const bundle = makeBundle({
          debtor: { name: s.debtorName, account: s.debtorIban },
          creditor: { name: s.creditorName, account: s.creditorIban },
          remittanceText: `${s.creditorName} ${s.creditorIban}`,
          messages: [message],
        })
        const tokens = buildTokenMap(bundle)
        const tokenized = JSON.stringify(tokenizeEvidence(bundle, tokens), (_key, value: unknown) =>
          typeof value === 'bigint' ? value.toString() : value,
        )
        const visible = stripTokens(tokenized).toLowerCase()
        for (const secret of [
          s.debtorName,
          s.creditorName,
          s.debtorIban,
          s.creditorIban,
          s.messageEmail,
          s.messageWallet,
          s.messageCard,
          s.messageIban,
        ]) {
          expect(visible).not.toContain(secret.toLowerCase())
        }
        const tokenizedMessage = tokenizeEvidence(bundle, tokens).customerMessages[0]?.text ?? ''
        expect(tokens.detokenizeText(tokenizedMessage)).toBe(message)
      }),
    )
  })

  it('detokenize restores the values of a proposal', () => {
    fc.assert(
      fc.property(scenario, (s) => {
        const bundle = makeBundle({
          debtor: { name: s.debtorName, account: s.debtorIban },
          creditor: { name: s.creditorName, account: s.creditorIban },
          messages: [`${s.messageEmail} ${s.messageIban}`],
        })
        const tokens = buildTokenMap(bundle)
        const result = detokenizeProposal(
          requestInfo('[NAME:creditor] [IBAN:creditor] [EMAIL:message#1] [IBAN:message#1]'),
          tokens,
        )
        expect(result.params).toStrictEqual({
          message: `${s.creditorName} ${s.creditorIban} ${s.messageEmail} ${s.messageIban}`,
        })
      }),
    )
  })
})
