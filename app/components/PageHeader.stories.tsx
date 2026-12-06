import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { CaseStatus } from '../../contract/cases/caseEnums.consts'
import { PageHeader } from './PageHeader'
import { StatusBadge } from './StatusBadge'

const meta = {
  component: PageHeader,
  args: { title: 'Cases' },
} satisfies Meta<typeof PageHeader>

export default meta

type Story = StoryObj<typeof meta>

export const TitleOnly: Story = {}

/** Controls or status beside the title, as on a case page. */
export const WithStatus: Story = {
  args: { title: 'INV-2026-0042', children: <StatusBadge status={CaseStatus.NeedsReview} /> },
}
