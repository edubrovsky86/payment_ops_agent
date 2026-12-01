import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'

import { mockApiClient } from '../../.storybook/mockApiClient'
import { ApiError } from '../api-client/ApiError'
import { LogoutButton } from './LogoutButton'

/** The status the API answers when it cannot end the session. */
const SERVICE_UNAVAILABLE = 503

const meta = {
  component: LogoutButton,
} satisfies Meta<typeof LogoutButton>

export default meta

type Story = StoryObj<typeof meta>

const logout = fn(() => Promise.resolve())

export const SignsOut: Story = {
  parameters: mockApiClient({ logout }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Sign out' }))
    await expect(logout).toHaveBeenCalledOnce()
    await expect(canvas.getByRole('alert')).toBeEmptyDOMElement()
  },
}

/** The API refused: the message shows beside the button. */
export const Failed: Story = {
  parameters: mockApiClient({
    logout: () => Promise.reject(new ApiError(SERVICE_UNAVAILABLE, 'unavailable', 'Sign out is unavailable.')),
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Sign out' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Sign out is unavailable.')
  },
}
