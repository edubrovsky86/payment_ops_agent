import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, waitFor } from 'storybook/test'

import { mockApiClient } from '../../../../../.storybook/mockApiClient'
import { Toaster } from '../../../../components/ui/Toaster'
import { reversalRequestFixture } from '../../../../../contract/api/__tests__/reversalRequestFixture'
import { ApiError } from '../../../../apiClient/api.errors'
import { RequestReversalForm } from './RequestReversalForm'

import type { ApiClient } from '../../../../apiClient/apiClient/apiClient'

/** The status the API answers when the gateway refuses the reversal. */
const CONFLICT = 409

const requested = reversalRequestFixture()

const meta = {
  component: RequestReversalForm,
  // The toast that confirms an outcome needs its host, as in the app shell.
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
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

    // The status region says it while the form is on screen; a toast says it once the refresh removes the form.
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent(
        'Reversal requested. It needs 2 approvals from other reviewers.',
      ),
    )
    await waitFor(() =>
      expect(canvas.getAllByText('Reversal requested. It needs 2 approvals from other reviewers.')).toHaveLength(2),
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
