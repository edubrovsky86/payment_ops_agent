import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'

import { ErrorState } from './error-state'

const meta = {
  component: ErrorState,
  args: { message: 'The case queue could not be loaded.' },
} satisfies Meta<typeof ErrorState>

export default meta

type Story = StoryObj<typeof meta>

/** A section that failed to load announces itself. */
export const MessageOnly: Story = {
  args: { role: 'alert' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('The case queue could not be loaded.')
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}

export const WithRetry: Story = {
  args: { role: 'alert', onRetry: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }))
    await expect(args.onRetry).toHaveBeenCalledOnce()
  },
}

/** Inside an `AlertRegion` (a failed action), which announces it: no role of its own. */
export const InsideAlertRegion: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('alert')).toBeNull()
    await expect(canvas.getByText('The case queue could not be loaded.')).toBeVisible()
  },
}

export const DarkScheme: Story = { args: { onRetry: fn() }, globals: { colorScheme: 'dark' } }
