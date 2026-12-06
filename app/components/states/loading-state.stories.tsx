import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { LoadingState } from './loading-state'

const meta = {
  component: LoadingState,
  args: { label: 'Loading cases' },
} satisfies Meta<typeof LoadingState>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading cases…')
  },
}
