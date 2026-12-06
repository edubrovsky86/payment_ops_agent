import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'

import { mockApiClient } from '../../../.storybook/mock-api-client'
import { ApiError } from '../../api-client/api.errors'
import { LogoutButton } from './logout-button'

/** The status the API answers when it cannot end the session. */
const SERVICE_UNAVAILABLE = 503

const meta = {
  component: LogoutButton,
} satisfies Meta<typeof LogoutButton>

export default meta

type Story = StoryObj<typeof meta>

/** Records the sign-outs sent; the story that uses it sets its answer in `beforeEach`. */
const logout = fn<() => Promise<void>>()

export const SignsOut: Story = {
  parameters: mockApiClient({ logout }),
  beforeEach: () => {
    logout.mockReset()
    logout.mockResolvedValue(undefined)
  },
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
