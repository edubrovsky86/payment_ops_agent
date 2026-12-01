import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'

import { ErrorState } from './ErrorState'

const meta = {
  component: ErrorState,
  args: { message: 'The case queue could not be loaded.' },
} satisfies Meta<typeof ErrorState>

export default meta

type Story = StoryObj<typeof meta>

export const MessageOnly: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('The case queue could not be loaded.')
    await expect(canvas.queryByRole('button')).toBeNull()
  },
}

export const WithRetry: Story = {
  args: { onRetry: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }))
    await expect(args.onRetry).toHaveBeenCalledOnce()
  },
}

export const DarkScheme: Story = { args: { onRetry: fn() }, globals: { colorScheme: 'dark' } }
