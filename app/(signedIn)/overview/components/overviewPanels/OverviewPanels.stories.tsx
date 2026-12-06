import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { Role } from '../../../../../contract/auth/session.types'
import { OVERVIEW_ALL_CLOSED, OVERVIEW_WITH_OPEN_CASES } from '../overviewData.consts'
import { OverviewPanels } from './OverviewPanels'

const meta = {
  component: OverviewPanels,
  args: { overview: OVERVIEW_WITH_OPEN_CASES, role: Role.Ops },
} satisfies Meta<typeof OverviewPanels>

export default meta

type Story = StoryObj<typeof meta>

/** Ops sees how many compliance cases are left out of its counts. */
export const OpsWithOpenCases: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('4 cases need review.')).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Review cases' })).toHaveAttribute(
      'href',
      '/cases?status=needs_review',
    )
    await expect(canvas.getByText('6 cases with compliance are not shown for your role.')).toBeVisible()
    await expect(canvas.getByTestId('suspense-indicator')).toHaveTextContent(
      'Suspense holds money for 20 open case(s).',
    )
  },
}

export const Compliance: Story = {
  args: { role: Role.Compliance },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/cases with compliance are not shown/)).toBeNull()
  },
}

/** Nothing waits: no call to review. */
export const AllClosed: Story = {
  args: { overview: OVERVIEW_ALL_CLOSED },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No cases need review.')).toBeVisible()
    await expect(canvas.queryByRole('link', { name: 'Review cases' })).toBeNull()
  },
}

/** One case: the sentence is singular. */
export const OneCase: Story = {
  args: {
    overview: {
      ...OVERVIEW_WITH_OPEN_CASES,
      caseCounts: { ...OVERVIEW_WITH_OPEN_CASES.caseCounts, needs_review: 1 },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('1 case needs review.')).toBeVisible()
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
