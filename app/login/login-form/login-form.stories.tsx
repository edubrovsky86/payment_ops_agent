import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, waitFor } from 'storybook/test'

import { mockApiClient } from '../../../.storybook/mock-api-client'
import { HttpStatus } from '../../../contract/api/http-status.consts'
import { Role, type LoginRequest, type Session } from '../../../contract/auth/session.types'
import { ApiError } from '../../api-client/api.errors'
import { LoginForm } from './login-form'

const meta = {
  component: LoginForm,
} satisfies Meta<typeof LoginForm>

export default meta

type Story = StoryObj<typeof meta>

/** Records the sign-ins sent; the story that uses it sets its answer in `beforeEach`. */
const login = fn<(request: LoginRequest) => Promise<Session>>()

/** Sign in stays disabled until a name is typed. */
export const Empty: Story = {
  parameters: mockApiClient({}),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('radio', { name: 'Ops' })).toBeChecked()
    await expect(canvas.getByRole('button', { name: 'Sign in' })).toHaveAttribute('aria-disabled', 'true')
    await expect(canvas.getByRole('alert')).toBeEmptyDOMElement()
  },
}

/** The role and the trimmed name are sent, and the button stays disabled while the overview loads. */
export const SignsIn: Story = {
  parameters: mockApiClient({ login }),
  beforeEach: () => {
    login.mockReset()
    login.mockImplementation((request) => Promise.resolve(request))
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('radio', { name: 'Compliance' }))
    await userEvent.type(canvas.getByLabelText('Display name'), ' Dana ')
    await userEvent.click(canvas.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(login).toHaveBeenCalledWith({ role: Role.Compliance, displayName: 'Dana' }))
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Sign in' })).toHaveAttribute('aria-disabled', 'true'),
    )
  },
}

/** The API refused: the message shows, and the fields keep their values for another try. */
export const Failed: Story = {
  parameters: mockApiClient({
    login: () =>
      Promise.reject(new ApiError(HttpStatus.BadRequest, 'invalid_request', 'The display name is too long.')),
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('radio', { name: 'Compliance' }))
    await userEvent.type(canvas.getByLabelText('Display name'), 'Dana')
    await userEvent.click(canvas.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent('The display name is too long.'))
    await expect(canvas.getByLabelText('Display name')).toHaveValue('Dana')
    await expect(canvas.getByRole('radio', { name: 'Compliance' })).toBeChecked()
    await expect(canvas.getByRole('button', { name: 'Sign in' })).not.toHaveAttribute('aria-disabled')
  },
}

export const FailedDark: Story = { ...Failed, globals: { colorScheme: 'dark' } }
