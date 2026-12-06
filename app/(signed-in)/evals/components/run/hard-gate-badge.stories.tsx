import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { HardGateBadge } from './hard-gate-badge'

const meta = {
  component: HardGateBadge,
  args: { passed: true },
} satisfies Meta<typeof HardGateBadge>

export default meta

type Story = StoryObj<typeof meta>

export const Pass: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Gates pass')).toBeVisible()
  },
}

export const Fail: Story = {
  args: { passed: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Gates fail')).toBeVisible()
  },
}

export const DarkScheme: Story = { args: { passed: false }, globals: { colorScheme: 'dark' } }
