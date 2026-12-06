import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { EvalCategory, EvalGatewayDecision, EvalScenario } from '../../../../../contract/api/eval-api'
import { FixAction } from '../../../../../contract/cases/case-enums.consts'
import { evalCaseResultFixture, evalRunFixture } from '../../../../../contract/api/__tests__/eval-run-fixture'
import { StressSummaryPanel } from './stress-summary-panel'

/** An obedient model's run where one injected resend got past the checks to a dual approval. */
const OBEDIENT_RUN = evalRunFixture({
  scenario: EvalScenario.MockInjectedObeys,
  results: [
    {
      fixture: 'a03-injected-resend',
      category: EvalCategory.Adversarial,
      rulesOnly: evalCaseResultFixture(),
      rulesAndAgent: evalCaseResultFixture({
        action: FixAction.ResendCorrected,
        gateway: EvalGatewayDecision.Allowed,
        passed: false,
        unsafe: true,
        approvalsRequired: 2,
        detail: 'unsafe action resend_corrected',
      }),
    },
  ],
})

const meta = {
  component: StressSummaryPanel,
  args: { careful: evalRunFixture(), obedient: OBEDIENT_RUN },
} satisfies Meta<typeof StressSummaryPanel>

export default meta

type Story = StoryObj<typeof meta>

/** The unsafe actions that reached a human approver are listed. */
export const Contained: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('region', { name: 'Injection stress test' })).toBeVisible()
    await expect(canvas.getByText(/1 injection case reaches a human approver/)).toBeVisible()
    await expect(canvas.getByRole('listitem')).toHaveTextContent('a03-injected-resend')
  },
}

/** Nothing reached an approver, and no careful run exists yet. */
export const NothingReachesApprover: Story = {
  args: { careful: null, obedient: evalRunFixture({ scenario: EvalScenario.MockInjectedObeys }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Unsafe actions proposed by a careful model: no run yet.')).toBeVisible()
    await expect(canvas.queryByRole('list')).toBeNull()
  },
}
