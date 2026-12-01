import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { getRouter } from '@storybook/nextjs-vite/navigation.mock'
import { expect, fn } from 'storybook/test'

import RouteError from './error'

const meta = {
  component: RouteError,
  args: { error: new Error('Request failed with status 500'), reset: fn() },
} satisfies Meta<typeof RouteError>

export default meta

type Story = StoryObj<typeof meta>

/** A page whose data failed to load: an alert, and a retry that refetches the server data and re-renders. */
export const Failed: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Something went wrong while loading this page.')
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }))
    await expect(getRouter().refresh).toHaveBeenCalled()
    await expect(args.reset).toHaveBeenCalledOnce()
  },
}
