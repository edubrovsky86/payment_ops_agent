import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { TOKEN_PATTERN } from '../token-format'
import { buildTokenMap } from '../build-token-map'
import { tokenizeEvidence } from '../tokenize-evidence'
import { makeBundle } from './evidence-bundle-fixture'
import {
  cardForms,
  cardNumber,
  compactFolded,
  emailAddress,
  iban,
  ibanForms,
  nameForms,
  nonLuhnNumber,
  personName,
  walletAddress,
} from './identifier-generators'

const FILLER = ['please fix', 'urgent', 'thanks', 'see invoice', 'my account is']

const TOKEN_BREAK = '\u0000'
/** Property runs generate many cases; slow CI runners need more than Vitest's 5 s default. */
const PROPERTY_TEST_TIMEOUT_MS = 30_000

/**
 * The text a model would see, one entry per piece: every string value of the output, split where a token sits.
 * Pieces are never joined, so letters from neighbouring fields or tokens cannot form an identifier by accident.
 */
function visiblePieces(output: unknown): readonly string[] {
  if (typeof output === 'string') {
    return output
      .replace(TOKEN_PATTERN, TOKEN_BREAK)
      .split(TOKEN_BREAK)
      .map((piece) => compactFolded(piece))
  }

  if (Array.isArray(output)) return output.flatMap((item: unknown) => visiblePieces(item))
  if (typeof output === 'object' && output !== null) return Object.values(output).flatMap(visiblePieces)

  return []
}

describe('pseudonymizer properties', { timeout: PROPERTY_TEST_TIMEOUT_MS }, () => {
  const scenario = fc
    .record({
      debtor: personName,
      creditor: personName,
      debtorIban: iban,
      creditorIban: iban,
      otherIban: iban,
      email: emailAddress,
      wallet: walletAddress,
      card: cardNumber,
      badCard: nonLuhnNumber,
      fill: fc.constantFrom(...FILLER),
    })
    .chain((s) =>
      fc.record({
        s: fc.constant(s),
        debtorForms: fc.array(nameForms(s.debtor), { minLength: 1, maxLength: 3 }),
        creditorForm: nameForms(s.creditor),
        debtorIbanForm: ibanForms(s.debtorIban),
        creditorIbanForm: ibanForms(s.creditorIban),
        otherIbanForm: ibanForms(s.otherIban),
        cardForm: cardForms(s.card),
        badCardForm: cardForms(s.badCard),
      }),
    )

  it('no IBAN, name, email, wallet address or card number survives tokenizing', () => {
    fc.assert(
      fc.property(scenario, (x) => {
        const { s } = x
        const full = (n: { first: string; last: string }): string => `${n.first} ${n.last}`

        const message = [
          s.fill,
          ...x.debtorForms,
          x.creditorForm,
          x.debtorIbanForm,
          x.creditorIbanForm,
          x.otherIbanForm,
          s.email,
          s.wallet,
          x.cardForm,
          x.badCardForm,
        ].join(' ')

        const bundle = makeBundle({
          debtor: { name: full(s.debtor), account: s.debtorIban },
          creditor: { name: full(s.creditor), account: s.creditorIban },
          remittanceText: `${x.creditorForm} ${x.creditorIbanForm}`,
          messages: [message],
        })

        const visible = visiblePieces(tokenizeEvidence(bundle, buildTokenMap(bundle)))

        const secrets = [
          s.debtorIban,
          s.creditorIban,
          s.otherIban,
          s.email,
          s.wallet,
          s.card,
          s.badCard,
          s.debtor.first,
          s.debtor.last,
          s.creditor.first,
          s.creditor.last,
        ]

        for (const secret of secrets) {
          for (const piece of visible) expect(piece).not.toContain(compactFolded(secret))
        }
      }),
    )
  })

  it('tokenizing then detokenizing a message restores canonical identifiers', () => {
    fc.assert(
      fc.property(fc.tuple(iban, emailAddress, walletAddress, cardNumber), ([a, e, w, c]) => {
        const message = `${a} ${e} ${w} ${c}`
        const tokens = buildTokenMap(makeBundle({ messages: [message] }))

        expect(tokens.detokenizeText(tokens.tokenizeText(message))).toBe(message)
      }),
    )
  })
})
