import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { Quote } from './quote'

const meta = {
  component: Quote,
  args: {
    caption: 'Customer reply, received through the simulated channel',
    children: 'The beneficiary name should be Jane Doe, not J. Doe.',
  },
} satisfies Meta<typeof Quote>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
