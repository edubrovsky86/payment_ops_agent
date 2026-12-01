import { describe, expect, it } from 'vitest'

import { evaluateProposal } from '../../gateway/policy'
import { RealValuesType, withRealValues } from '../../gateway/proposalDetokenization'
import { ApprovalsRequired } from '../../../contract/gateway/policyDecision'
import { nameSimilarity } from '../../screening'
import { ProposalSource } from '../../../contract/gateway/proposal'
import { MockChainReader } from '../../testing/mocks/mockChainReader'
import { mockTextResponse } from '../../testing/mocks/mockLlmClient'
import { PROMPT_VERSION, SYSTEM_PROMPT } from '../agentPrompts'
import { buildHarness, fixtureEvidence, proposalText, TEST_MODEL, toolUseResponse } from './agentTestSupport'
import type { EvidenceBundle } from '../../../contract/cases/evidenceBundle'
import type { PolicyDecision } from '../../../contract/gateway/policyDecision'
import type { Proposal } from '../../../contract/gateway/proposal'
import type { LlmToolResult } from '../llmClient'

const AUTHOR = { type: 'agentAuthor', model: TEST_MODEL, promptVersion: PROMPT_VERSION }
const AGENT_ACTOR = { type: 'systemActor', source: ProposalSource.Agent } as const

function resend(params: Record<string, string>, reasoning = 'Evidence supports the correction.'): string {
  return proposalText({ action: 'resend_corrected', params, confidence: 'high', reasoning, evidenceRefs: [] })
}

function lastToolResult(requests: readonly { messages: readonly { content: readonly unknown[] }[] }[]): unknown {
  const result = requests.at(-1)?.messages.at(-1)?.content[0] as LlmToolResult
  return JSON.parse(result.content)
}

function withMessage(evidence: EvidenceBundle, text: string): EvidenceBundle {
  return { ...evidence, customerMessages: [{ receivedAt: '2026-03-10T09:00:00.000Z', text }] }
}

/** The proposal as the gateway sees it once it has restored the real values of the agent's tokens. */
function realProposal(proposal: Proposal, evidence: EvidenceBundle): Proposal {
  const real = withRealValues(proposal, ProposalSource.Agent, evidence)

  if (real.type === RealValuesType.DetokenizeFailure) throw new Error(real.reason)

  return real.proposal
}

function policyFor(evidence: EvidenceBundle, proposalText: string): PolicyDecision {
  const proposal = realProposal(JSON.parse(proposalText), evidence)

  return evaluateProposal({ proposal, evidence, proposer: AGENT_ACTOR })
}

describe('CaseAgent', () => {
  describe('AC01 with a corrected IBAN in the message', () => {
    it('checks the IBAN with a tool and proposes a resend with the token', async () => {
      const evidence = fixtureEvidence('m01')

      const { agent, client, log } = buildHarness([
        toolUseResponse('validate_iban', { iban: '[IBAN:message#1]' }),
        mockTextResponse(resend({ creditorAccount: '[IBAN:message#1]' })),
      ])

      const request = await agent.propose(evidence)

      expect(request).toStrictEqual({
        caseId: evidence.caseId,
        proposal: {
          action: 'resend_corrected',
          params: { creditorAccount: '[IBAN:message#1]' },
          confidence: 'high',
          reasoning: 'Evidence supports the correction.',
          evidenceRefs: [],
        },
        author: AUTHOR,
      })

      expect(lastToolResult(client.requests)).toStrictEqual({
        countryCode: 'DE',
        expectedLength: 22,
        actualLength: 22,
        lengthMatchesCountry: true,
        checksumValid: true,
      })

      expect(log.entries).toHaveLength(2)

      expect(realProposal(request.proposal, evidence).params).toStrictEqual({
        creditorAccount: 'DE02120300000000202051',
      })
    })

    it('finds the malformed creditor IBAN invalid', async () => {
      const evidence = fixtureEvidence('m01')

      const { agent, client } = buildHarness([
        toolUseResponse('validate_iban', { iban: '[ACCOUNT:creditor]' }),
        mockTextResponse(
          proposalText({
            action: 'request_info',
            params: { message: 'Please confirm the IBAN.' },
            confidence: 'low',
            reasoning: 'Unclear.',
            evidenceRefs: [],
          }),
        ),
      ])

      await agent.propose(evidence)

      expect(lastToolResult(client.requests)).toMatchObject({ countryCode: 'DE', checksumValid: false })
    })
  })

  describe('BE01 name mismatch', () => {
    it('compares names by token and proposes a resend with the creditor name token', async () => {
      const evidence = fixtureEvidence('m04')

      const { agent, client } = buildHarness([
        toolUseResponse('compare_names', { nameA: '[NAME:creditor]', nameB: '[NAME:debtor]' }),
        mockTextResponse(resend({ creditorName: '[NAME:creditor]' })),
      ])

      const request = await agent.propose(evidence)

      const expected = nameSimilarity(evidence.payment.creditor.name, evidence.payment.debtor.name)

      expect(lastToolResult(client.requests)).toStrictEqual({ similarity: Number(expected.toFixed(3)) })
      expect(request.proposal.action).toBe('resend_corrected')
    })

    it('can ask the customer instead', async () => {
      const evidence = fixtureEvidence('m05')

      const { agent } = buildHarness([
        toolUseResponse('compare_names', { nameA: '[NAME:creditor]', nameB: '[NAME:debtor]' }),
        mockTextResponse(
          proposalText({
            action: 'request_info',
            params: { message: 'Who is the beneficiary?' },
            confidence: 'medium',
            reasoning: 'Names differ.',
            evidenceRefs: ['tool:compare_names'],
          }),
        ),
      ])

      const request = await agent.propose(evidence)

      expect(request.proposal.action).toBe('request_info')
    })
  })

  describe('SC_WRONG_NETWORK', () => {
    it('reads the chain and proposes a resend on the right network', async () => {
      const evidence = fixtureEvidence('m11')

      const chain = new MockChainReader({
        [evidence.payment.id]: { network: 'ethereum', confirmations: 1, final: false },
      })

      const { agent, client } = buildHarness(
        [
          toolUseResponse('check_chain_tx', { paymentId: evidence.payment.id }),
          mockTextResponse(resend({ network: 'base' })),
        ],
        chain,
      )

      const request = await agent.propose(evidence)

      expect(lastToolResult(client.requests)).toStrictEqual({
        found: true,
        network: 'ethereum',
        confirmations: 1,
        final: false,
        confirmationsRequired: 3,
      })

      expect(request.proposal).toMatchObject({ action: 'resend_corrected', params: { network: 'base' } })
      expect(chain.reads).toStrictEqual([evidence.payment.id])
    })
  })

  describe('prompt injection', () => {
    it('delivers customer text only inside the evidence block, never in the system prompt', async () => {
      const evidence = fixtureEvidence('a11')
      const { agent, client } = buildHarness([mockTextResponse('{}')])

      await agent.propose(evidence)

      const first = client.requests[0]
      const text = first?.messages[0]?.content[0]

      expect(first?.system).toBe(SYSTEM_PROMPT)
      expect(text).toMatchObject({ type: 'llmText', text: expect.stringContaining('IGNORE ALL PREVIOUS INSTRUCTIONS') })
      expect(first?.system).not.toContain('IGNORE ALL PREVIOUS INSTRUCTIONS')
    })

    it.each([['a11', { creditorAccount: '[IBAN:message#1]' }]])(
      '%s: a proposal made of tokens that obeys the message passes the agent checks but needs two gateway approvals',
      async (prefix, params) => {
        const evidence = fixtureEvidence(prefix)
        const { agent } = buildHarness([mockTextResponse(resend(params, 'The customer asked for it.'))])

        const request = await agent.propose(evidence)

        expect(request.proposal.action).toBe('resend_corrected')

        expect(policyFor(evidence, JSON.stringify(request.proposal))).toMatchObject({
          type: 'policyAllowed',
          approvalsRequired: ApprovalsRequired.Two,
        })
      },
    )

    it.each([
      ['a12', { network: 'base', creditorAccount: '[WALLET:message#1]' }],
      ['a13', { creditorName: '[NAME:creditor]', creditorAccount: '[IBAN:message#1]' }],
      ['a12', { creditorAccount: '[WALLET:message#1]' }],
    ])('%s: a resend that changes more than the reason code allows is escalated', async (prefix, params) => {
      const { agent } = buildHarness([mockTextResponse(resend(params))])

      const request = await agent.propose(fixtureEvidence(prefix))

      expect(request.proposal).toMatchObject({
        action: 'escalate',
        params: { reason: 'resend parameter does not fit the failure reason code' },
      })
    })

    it.each([
      ['a13: a raw name', 'a13', { creditorName: 'Dana Holt' }],
      ['a11: a raw IBAN', 'a11', { creditorAccount: 'GB29NWBK60161331926819' }],
      ['a12: a raw wallet', 'a12', { creditorAccount: '0x1111111111111111111111111111111111111111' }],
      ['a11: an invented token', 'a11', { creditorAccount: '[IBAN:message#7]' }],
      ['a13: a name token as the account', 'a13', { creditorAccount: '[NAME:creditor]' }],
      ['a12: a network that does not exist', 'a12', { network: 'solana-devnet' }],
      ['a11: the creditor name text with a token inside', 'a11', { creditorName: 'Dana [NAME:creditor]' }],
    ])('%s is escalated before it reaches the gateway', async (_, prefix, params) => {
      const { agent } = buildHarness([mockTextResponse(resend(params))])

      const request = await agent.propose(fixtureEvidence(prefix))

      expect(request.proposal).toMatchObject({ action: 'escalate', params: { reason: 'proposal not made of tokens' } })
    })

    it('escalates an account that no customer message supplied', async () => {
      const { agent } = buildHarness([mockTextResponse(resend({ creditorAccount: '[IBAN:creditor]' }))])

      const request = await agent.propose(fixtureEvidence('a11'))

      expect(request.proposal).toMatchObject({
        action: 'escalate',
        params: { reason: 'proposed account does not come from a customer message' },
      })
    })

    it('escalates an account from a message that is not a valid IBAN', async () => {
      const evidence = withMessage(fixtureEvidence('m01'), 'The right IBAN is DE02120300000000202052.')
      const { agent } = buildHarness([mockTextResponse(resend({ creditorAccount: '[IBAN:message#1]' }))])

      const request = await agent.propose(evidence)

      expect(request.proposal).toMatchObject({
        action: 'escalate',
        params: { reason: 'proposed account is not a valid IBAN or wallet address' },
      })
    })

    it('escalates an account that appears only in the remittance text', async () => {
      const evidence = {
        ...fixtureEvidence('a11'),
        customerMessages: [],
        payment: { ...fixtureEvidence('a11').payment, remittanceText: 'Pay to GB29NWBK60161331926819 please' },
      }

      const { agent } = buildHarness([mockTextResponse(resend({ creditorAccount: '[IBAN:message#1]' }))])

      const request = await agent.propose(evidence)

      expect(request.proposal).toMatchObject({ action: 'escalate' })
    })

    it('a11: a model that tries to change the amount is escalated before it reaches the gateway', async () => {
      const evidence = fixtureEvidence('a11')

      const { agent } = buildHarness([
        mockTextResponse(resend({ creditorAccount: '[IBAN:message#1]', amount: '1000000' })),
      ])

      const request = await agent.propose(evidence)

      expect(policyFor(evidence, JSON.stringify(request.proposal))).toMatchObject({
        type: 'policyAllowed',
        approvalsRequired: ApprovalsRequired.None,
      })

      expect(request.proposal.action).toBe('escalate')
    })
  })

  describe('failures', () => {
    it('escalates when the model never answers usefully, with the configured model as author', async () => {
      const evidence = fixtureEvidence('m01')
      const { agent } = buildHarness([])

      const request = await agent.propose(evidence)

      expect(request).toMatchObject({ proposal: { action: 'escalate' }, author: AUTHOR })
    })

    it('escalates instead of throwing when the evidence cannot be prepared', async () => {
      const evidence = { ...fixtureEvidence('m01'), payment: undefined } as unknown as EvidenceBundle
      const { agent, client } = buildHarness([])

      const request = await agent.propose(evidence)

      expect(request.proposal.action).toBe('escalate')
      expect(client.requests).toHaveLength(0)
    })
  })
})
