import { describe, expect, it } from 'vitest'

import { evidenceFixture } from './evidenceFixture'
import { buildResendRequest } from '../resendPaymentCreator'
import { proposalSchema } from '../../../contract/gateway/proposal'
import { proposalIdSchema } from '../../../contract/ids/entityIds'

function resend(params: Record<string, string>) {
  const proposal = proposalSchema.parse({
    action: 'resend_corrected',
    params,
    confidence: 'high',
    reasoning: 'Corrected name',
    evidenceRefs: [],
  })

  if (proposal.action !== 'resend_corrected') throw new Error('unreachable')

  return proposal
}

describe('buildResendRequest', () => {
  describe('when the proposal corrects the name', () => {
    it('keeps everything else of the failed payment and points to it', () => {
      const request = buildResendRequest(
        evidenceFixture(),
        resend({ creditorName: 'Robert Smith' }),
        proposalIdSchema.parse('prop-1'),
      )

      expect(request).toStrictEqual({
        idempotencyKey: 'proposal:prop-1:resend',
        rail: 'sepa',
        debitAccountId: 'customer-eur',
        amount: 10_000n,
        currency: 'EUR',
        debtor: { name: 'Ada Lovelace', account: 'DE89370400440532013000' },
        creditor: { name: 'Robert Smith', account: 'FR1420041010050500013M02606' },
        remittanceText: 'Invoice 42',
        resendsPaymentId: 'payment-1',
      })
    })
  })

  describe('when the proposal corrects the account and network', () => {
    it('uses the corrected values', () => {
      const request = buildResendRequest(
        evidenceFixture(),
        resend({ creditorAccount: 'DE00', network: 'base' }),
        proposalIdSchema.parse('prop-2'),
      )

      expect(request.creditor).toStrictEqual({ name: 'Bob Smith', account: 'DE00', network: 'base' })
    })
  })
})
