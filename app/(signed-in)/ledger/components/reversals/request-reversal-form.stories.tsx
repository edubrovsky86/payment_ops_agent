import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'

import { mockApiClient } from '../../../../../.storybook/mock-api-client'
import { reversalRequestFixture } from '../../../../../contract/api/__tests__/reversal-request-fixture'
import { ApiError } from '../../../../api-client/api.errors'
import { RequestReversalForm } from './request-reversal-form'

import type { ApiClient } from '../../../../api-client/api-client/api-client'

/** The status the API answers when the gateway refuses the reversal. */
const CONFLICT = 409

const requested = reversalRequestFixture()

const meta = {
  component: RequestReversalForm,
  args: { transactionId: requested.transactionId },
} satisfies Meta<typeof RequestReversalForm>

export default meta

type Story = StoryObj<typeof meta>

/** Records the requests sent; the story that uses it sets its answer in `beforeEach`. */
const requestReversal = fn<ApiClient['requestReversal']>()

/** Folded away: only the summary shows. */
export const Closed: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Request reversal', { selector: 'summary' })).toBeVisible()
    await expect(canvas.queryByRole('textbox')).not.toBeVisible()
  },
}

/** The request stays disabled until there is a reason; sending it says what happens next and locks the form. */
export const Requests: Story = {
  parameters: mockApiClient({ requestReversal }),
  beforeEach: () => {
    requestReversal.mockReset()
    requestReversal.mockResolvedValue(requested)
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Request reversal', { selector: 'summary' }))

    const submit = canvas.getByRole('button', { name: 'Request reversal' })
    const reason = canvas.getByRole('textbox', { name: 'Why was this posting a mistake?' })

    await expect(submit).toHaveAttribute('aria-disabled', 'true')
    await userEvent.type(reason, '  Funded the wrong customer account ')
    await userEvent.click(submit)

    await expect(await canvas.findByText('Reversal requested. It needs 2 approvals from other reviewers.')).toBe(
      canvas.getByRole('status'),
    )
    await expect(requestReversal.mock.lastCall?.[0]).toMatchObject({
      transactionId: args.transactionId,
      reason: 'Funded the wrong customer account',
    })
    await expect(reason).toBeDisabled()
  },
}

/** The gateway refused: the alert says why and the request can be changed and sent again. */
export const Refused: Story = {
  parameters: mockApiClient({
    requestReversal: () =>
      Promise.reject(
        new ApiError(CONFLICT, 'conflict', 'A reversal of this transaction is already waiting for approval'),
      ),
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Request reversal', { selector: 'summary' }))
    await userEvent.type(canvas.getByRole('textbox', { name: 'Why was this posting a mistake?' }), 'Wrong account')
    await userEvent.click(canvas.getByRole('button', { name: 'Request reversal' }))

    await expect(await canvas.findByText('A reversal of this transaction is already waiting for approval')).toBe(
      canvas.getByRole('alert'),
    )
    await expect(canvas.getByRole('button', { name: 'Request reversal' })).not.toHaveAttribute('aria-disabled')
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
