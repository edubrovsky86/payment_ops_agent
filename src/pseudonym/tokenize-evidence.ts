import type { EvidenceBundle } from '../../contract/cases/evidence-bundle.types'
import type { Party } from '../../contract/rails/rail-types'

import { TokenKind } from './token-format'
import { accountKind } from './build-token-map'
import type { TokenMap } from './token-map'

function tokenizeParty(party: Party, tokens: TokenMap): Party {
  return {
    name: tokens.tokenFor(TokenKind.Name, party.name),
    account: tokens.tokenFor(accountKind(party.account), party.account),
    ...(party.network === undefined ? {} : { network: tokens.tokenizeText(party.network) }),
  }
}

function tokenizePayment(payment: EvidenceBundle['payment'], tokens: TokenMap): EvidenceBundle['payment'] {
  return {
    id: payment.id,
    rail: payment.rail,
    status: payment.status,
    amount: payment.amount,
    currency: payment.currency,
    debtor: tokenizeParty(payment.debtor, tokens),
    creditor: tokenizeParty(payment.creditor, tokens),
    remittanceText: tokens.tokenizeText(payment.remittanceText),
    ...(payment.resendsPaymentId === undefined ? {} : { resendsPaymentId: payment.resendsPaymentId }),
    createdAt: payment.createdAt,
    ...(payment.settledAt === undefined ? {} : { settledAt: payment.settledAt }),
  }
}

/**
 * Builds the evidence the prompt and the agent tools may see: structured fields become field tokens
 * (`[IBAN:creditor]`) and free text is scanned for personal data (`[IBAN:message#1]`). Amounts, ids, dates and
 * reason codes stay as they are.
 * @param bundle - the case evidence with real values
 * @param tokens - the token map built from the same bundle
 * @returns a bundle of the same shape without personal data
 */
export function tokenizeEvidence(bundle: EvidenceBundle, tokens: TokenMap): EvidenceBundle {
  return {
    caseId: bundle.caseId,
    route: bundle.route,
    payment: tokenizePayment(bundle.payment, tokens),
    ...(bundle.failureReasonCode === undefined ? {} : { failureReasonCode: bundle.failureReasonCode }),
    events: bundle.events,
    debtorAccount: {
      accountId: bundle.debtorAccount.accountId,
      holderName: tokens.tokenFor(TokenKind.Name, bundle.debtorAccount.holderName),
      currency: bundle.debtorAccount.currency,
    },
    priorPayments: bundle.priorPayments.map((p) => tokenizePayment(p, tokens)),
    customerMessages: bundle.customerMessages.map((m) => ({
      receivedAt: m.receivedAt,
      text: tokens.tokenizeText(m.text),
    })),
    caseHistory: bundle.caseHistory.map((h) => ({ at: h.at, description: tokens.tokenizeText(h.description) })),
  }
}
