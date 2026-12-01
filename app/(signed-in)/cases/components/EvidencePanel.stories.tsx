import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { buildCaseDetail } from './caseDetailData'
import { EvidencePanel } from './EvidencePanel'

const meta = {
  component: EvidencePanel,
  args: { evidence: buildCaseDetail().evidence },
} satisfies Meta<typeof EvidencePanel>

export default meta

type Story = StoryObj<typeof meta>

export const NoCustomerMessages: Story = {}

/** Customer text is quoted and captioned as data. */
export const WithCustomerMessage: Story = {
  args: {
    evidence: buildCaseDetail({
      customerMessages: [
        { receivedAt: '2026-03-02T11:00:00.000Z', text: 'The account was closed last month, please use my new IBAN.' },
      ],
    }).evidence,
  },
}
