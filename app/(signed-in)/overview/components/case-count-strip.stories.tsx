import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'

import { CaseCountStrip } from './case-count-strip'
import { OVERVIEW_ALL_CLOSED, OVERVIEW_WITH_OPEN_CASES } from './overview-data.consts'

const meta = {
  component: CaseCountStrip,
  args: { counts: OVERVIEW_WITH_OPEN_CASES.caseCounts },
} satisfies Meta<typeof CaseCountStrip>

export default meta

type Story = StoryObj<typeof meta>

export const WithCases: Story = {
  play: async ({ canvas }) => {
    const escalated = within(canvas.getByText('Escalated').closest('div') ?? document.body)

    await expect(canvas.getByLabelText('Cases by status')).toBeVisible()
    await expect(escalated.getByRole('definition')).toHaveTextContent('13')
    // A status the queue has a tab for links to it; processing passes quickly and has none.
    await expect(canvas.getByRole('link', { name: '13 Escalated' })).toHaveAttribute('href', '/cases?status=escalated')
    await expect(canvas.queryByRole('link', { name: '2 Processing' })).toBeNull()
  },
}

/** Every status is listed, with zero where there are no cases. */
export const AllClosed: Story = {
  args: { counts: OVERVIEW_ALL_CLOSED.caseCounts },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('definition').map((count) => count.textContent)).toStrictEqual([
      '0',
      '0',
      '0',
      '0',
      '0',
      '24',
    ])
  },
}
