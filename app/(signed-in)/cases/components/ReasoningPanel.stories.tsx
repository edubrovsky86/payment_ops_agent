import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { RETURN_TO_SENDER } from './caseDetailData'
import { ReasoningPanel } from './ReasoningPanel'

const meta = {
  component: ReasoningPanel,
  args: { proposal: RETURN_TO_SENDER },
} satisfies Meta<typeof ReasoningPanel>

export default meta

type Story = StoryObj<typeof meta>

/** The reasoning and the evidence it cites. */
export const WithEvidence: Story = {}

export const WithoutEvidence: Story = { args: { proposal: { ...RETURN_TO_SENDER, evidenceRefs: [] } } }
