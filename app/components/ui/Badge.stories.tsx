import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { Badge } from './Badge'

const meta = {
  component: Badge,
  args: { tone: 'neutral', children: 'New' },
} satisfies Meta<typeof Badge>

export default meta

type Story = StoryObj<typeof meta>

export const Neutral: Story = {}

export const Info: Story = { args: { tone: 'info', children: 'Processing' } }

export const Success: Story = { args: { tone: 'success', children: 'Closed' } }

export const Warning: Story = { args: { tone: 'warning', children: 'Needs review' } }

export const Attention: Story = { args: { tone: 'attention', children: 'Escalated' } }

export const Danger: Story = { args: { tone: 'danger', children: 'Blocked' } }

export const Outline: Story = { args: { tone: 'outline', children: 'Compliance' } }

/** Every tone in the dark scheme, so the axe scan checks their contrast there too. */
export const DarkScheme: Story = {
  globals: { colorScheme: 'dark' },
  render: () => (
    <p>
      <Badge tone="neutral">New</Badge> <Badge tone="info">Processing</Badge> <Badge tone="success">Closed</Badge>{' '}
      <Badge tone="warning">Needs review</Badge> <Badge tone="attention">Escalated</Badge>{' '}
      <Badge tone="danger">Blocked</Badge> <Badge tone="outline">Compliance</Badge>
    </p>
  ),
}
