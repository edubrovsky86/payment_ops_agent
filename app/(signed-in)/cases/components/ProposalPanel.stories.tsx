import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { CaseRoute, FixAction } from '../../../../contract/cases/caseEnums'
import { Confidence } from '../../../../contract/gateway/proposal'
import { buildCaseDetail } from './caseDetailData'
import { ProposalPanel } from './ProposalPanel'

const meta = {
  component: ProposalPanel,
  args: { view: buildCaseDetail().proposal! },
} satisfies Meta<typeof ProposalPanel>

export default meta

type Story = StoryObj<typeof meta>

/** A rule's return to sender: no parameters. */
export const ReturnToSender: Story = {}

/** The agent's resend, with its corrected details and the model that proposed it. */
export const AgentResend: Story = {
  args: {
    view: {
      ...buildCaseDetail({
        route: CaseRoute.Agent,
        proposal: {
          action: FixAction.ResendCorrected,
          params: { creditorName: 'Jon Smith', network: 'base' },
          confidence: Confidence.Medium,
          reasoning: 'The name differs by one letter from the account holder.',
          evidenceRefs: [],
        },
      }).proposal!,
      model: 'claude-sonnet',
      promptVersion: 'v3',
    },
  },
}
