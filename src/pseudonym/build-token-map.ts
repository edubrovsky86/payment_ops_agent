import { detectSpans } from './detection/detect-spans'
import { isValidIban } from './iban-validation'
import { canonicalValue, entryKey, formatToken, TokenKind } from './token-format'
import { isWalletAddress } from './wallet-address'
import type { TokenEntry } from './token-map'
import { MAX_FREE_TEXT_LENGTH, prepareFreeText, isKnownKind, TokenMap } from './token-map'

import type { EvidenceBundle } from '../../contract/cases/evidence-bundle.types'
import type { Party } from '../../contract/rails/rail-types'

/** Label of tokens found in free text: `[IBAN:message#1]`. */
export const FREE_TEXT_LABEL = 'message'

/** Labels of the structured field tokens: `[NAME:debtor]`. */
export const FieldLabel = {
  Debtor: 'debtor',
  Creditor: 'creditor',
  Holder: 'holder',
} as const

export interface FieldValue {
  readonly kind: TokenKind
  readonly label: string
  readonly value: string
}

/**
 * Classifies an account string.
 * @param account - an IBAN or wallet address
 * @returns the token kind it gets
 */
export function accountKind(account: string): TokenKind {
  if (isWalletAddress(account)) return TokenKind.Wallet
  return isValidIban(account) ? TokenKind.Iban : TokenKind.Account
}

export function partyFields(party: Party, label: string): readonly FieldValue[] {
  return [
    { kind: TokenKind.Name, label, value: party.name },
    { kind: accountKind(party.account), label, value: party.account },
  ]
}

export function structuredFields(bundle: EvidenceBundle): readonly FieldValue[] {
  return [
    ...partyFields(bundle.payment.debtor, FieldLabel.Debtor),
    ...partyFields(bundle.payment.creditor, FieldLabel.Creditor),
    { kind: TokenKind.Name, label: FieldLabel.Holder, value: bundle.debtorAccount.holderName },
    ...bundle.priorPayments.flatMap((payment, i) => [
      ...partyFields(payment.debtor, `prior#${i + 1}-${FieldLabel.Debtor}`),
      ...partyFields(payment.creditor, `prior#${i + 1}-${FieldLabel.Creditor}`),
    ]),
  ]
}

export function addEntry(entries: Map<string, TokenEntry>, field: FieldValue): void {
  const key = entryKey(field.kind, field.value)

  if (entries.has(key)) return
  entries.set(key, { token: formatToken(field.kind, field.label), kind: field.kind, value: field.value })
}

export function addFreeTextEntries(entries: Map<string, TokenEntry>, texts: readonly string[]): void {
  const counts = new Map<TokenKind, number>()

  for (const text of texts) {
    const safeText = prepareFreeText(text)
    const known = [...entries.values()].filter((e) => isKnownKind(e.kind))

    for (const span of detectSpans(safeText, known)) {
      if (span.start >= MAX_FREE_TEXT_LENGTH) break
      if (span.kind === TokenKind.Identifier || entries.has(span.key)) continue

      const count = (counts.get(span.kind) ?? 0) + 1

      counts.set(span.kind, count)

      entries.set(span.key, {
        token: formatToken(span.kind, `${FREE_TEXT_LABEL}#${count}`),
        kind: span.kind,
        value: canonicalValue(span.kind, safeText.slice(span.start, span.end)),
      })
    }
  }
}

export function freeTexts(bundle: EvidenceBundle): readonly string[] {
  return [
    bundle.payment.remittanceText,
    ...bundle.priorPayments.map((payment) => payment.remittanceText),
    ...bundle.customerMessages.map((message) => message.text),
    ...bundle.caseHistory.map((entry) => entry.description),
  ]
}

/**
 * Builds the token map of a case: field tokens for the structured fields, then numbered tokens for what the free
 * text holds. A pure function of the bundle.
 * @param bundle - the case evidence
 * @returns the token map
 */
export function buildTokenMap(bundle: EvidenceBundle): TokenMap {
  const entries = new Map<string, TokenEntry>()

  for (const field of structuredFields(bundle)) addEntry(entries, field)
  addFreeTextEntries(entries, freeTexts(bundle))

  return new TokenMap([...entries.values()])
}
