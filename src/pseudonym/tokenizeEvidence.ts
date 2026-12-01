import type { EvidenceBundle } from '../../contract/cases/evidenceBundle'
import type { Party } from '../../contract/rails/railTypes'

import { TokenKind } from './tokenFormat'
import { accountKind } from './tokenMap'
import type { TokenMap } from './tokenMap'

/**
 * Builds the evidence the prompt and the agent tools may see: structured fields become field tokens
 * (`[IBAN:creditor]`) and free text is scanned for personal data (`[IBAN:message#1]`). Amounts, ids, dates and
 * reason codes stay as they are.
 * @param bundle - the case evidence with real values
 * @param tokens - the token map built from the same bundle
 * @returns a bundle of the same shape without personal data
 */
export function tokenizeEvidence(bundle: EvidenceBundle, tokens: TokenMap): EvidenceBundle {
  const payment = (p: EvidenceBundle['payment']): EvidenceBundle['payment'] => ({
    id: p.id,
    rail: p.rail,
    status: p.status,
    amount: p.amount,
    currency: p.currency,
    debtor: tokenizeParty(p.debtor, tokens),
    creditor: tokenizeParty(p.creditor, tokens),
    remittanceText: tokens.tokenizeText(p.remittanceText),
    ...(p.resendsPaymentId === undefined ? {} : { resendsPaymentId: p.resendsPaymentId }),
    createdAt: p.createdAt,
    ...(p.settledAt === undefined ? {} : { settledAt: p.settledAt }),
  })

  return {
    caseId: bundle.caseId,
    route: bundle.route,
    payment: payment(bundle.payment),
    ...(bundle.failureReasonCode === undefined ? {} : { failureReasonCode: bundle.failureReasonCode }),
    events: bundle.events,
    debtorAccount: {
      accountId: bundle.debtorAccount.accountId,
      holderName: tokens.tokenFor(TokenKind.Name, bundle.debtorAccount.holderName),
      currency: bundle.debtorAccount.currency,
    },
    priorPayments: bundle.priorPayments.map(payment),
    customerMessages: bundle.customerMessages.map((m) => ({
      receivedAt: m.receivedAt,
      text: tokens.tokenizeText(m.text),
    })),
    caseHistory: bundle.caseHistory.map((h) => ({ at: h.at, description: tokens.tokenizeText(h.description) })),
  }
}

function tokenizeParty(party: Party, tokens: TokenMap): Party {
  return {
    name: tokens.tokenFor(TokenKind.Name, party.name),
    account: tokens.tokenFor(accountKind(party.account), party.account),
    ...(party.network === undefined ? {} : { network: tokens.tokenizeText(party.network) }),
  }
}
