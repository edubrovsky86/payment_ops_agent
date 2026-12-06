import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { EmptyState } from './empty-state'

const meta = {
  component: EmptyState,
  args: { message: 'No cases match these filters.' },
} satisfies Meta<typeof EmptyState>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}
