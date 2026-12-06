import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { Panel } from './panel'

const meta = {
  component: Panel,
  args: {
    title: 'Suspense balance',
    children: <p>Funds held while a failed payment waits for a decision.</p>,
  },
} satisfies Meta<typeof Panel>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('region', { name: 'Suspense balance' })).toBeVisible()
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
