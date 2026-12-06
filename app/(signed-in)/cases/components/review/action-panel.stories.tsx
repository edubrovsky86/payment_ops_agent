import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { Button } from '../../../../components/ui/button'
import { ActionPanel } from './action-panel'

const meta = {
  component: ActionPanel,
  args: {
    title: 'Choose a fix',
    children: <p>The agent didn&apos;t propose a fix, so an operations specialist chooses one.</p>,
  },
} satisfies Meta<typeof ActionPanel>

export default meta

type Story = StoryObj<typeof meta>

/** A case with nothing to approve: the title says what to do, the text says why. */
export const NothingToApprove: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('complementary', { name: 'Choose a fix' })).toBeVisible()
  },
}

/** With a subtitle and a control beside the title, as the decision panel uses it. */
export const WithSubtitleAndAction: Story = {
  args: {
    title: 'Return 18,500.00 EUR to Bluebird SAS',
    subtitle: 'Proposed by the rules',
    action: <Button type="button">Edit</Button>,
  },
}
