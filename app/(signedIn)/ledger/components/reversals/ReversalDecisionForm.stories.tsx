import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, waitFor } from 'storybook/test'

import { mockApiClient } from '../../../../../.storybook/mockApiClient'
import { Toaster } from '../../../../components/ui/Toaster'
import {
  reversalApprovalFixture,
  reversalRequestFixture,
} from '../../../../../contract/api/__tests__/reversalRequestFixture'
import { ReversalRequestStatus } from '../../../../../contract/ledger/ledger.enums'
import { transactionIdSchema } from '../../../../../contract/ids/entityIds.types'
import { ApiError } from '../../../../apiClient/api.errors'
import { ReversalDecisionForm } from './ReversalDecisionForm'

import type { ApiClient } from '../../../../apiClient/apiClient/apiClient'

/** The status the API answers when the requester tries to approve. */
const FORBIDDEN = 403

const open = reversalRequestFixture()

const meta = {
  component: ReversalDecisionForm,
  // The toast that confirms an outcome needs its host, as in the app shell.
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
  args: { requestId: open.id, subject: `the reversal of ${open.transactionId}` },
} satisfies Meta<typeof ReversalDecisionForm>

export default meta

type Story = StoryObj<typeof meta>

const approveReversal = fn<ApiClient['approveReversal']>()
const rejectReversal = fn<ApiClient['rejectReversal']>()

/** Nothing decided yet: Approve is ready, Reject waits for a note. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Approve' })).not.toHaveAttribute('aria-disabled')
    await expect(canvas.getByRole('button', { name: 'Reject' })).toHaveAttribute('aria-disabled', 'true')
  },
}

/** The first approval is recorded without a note; the form says one more is needed and locks. */
export const ApprovingFirst: Story = {
  parameters: mockApiClient({ approveReversal }),
  beforeEach: () => {
    approveReversal.mockReset()
    approveReversal.mockResolvedValue(reversalRequestFixture({ decisions: [reversalApprovalFixture('Ben')] }))
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))

    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Approval recorded: 1 of 2.'))
    await waitFor(() => expect(canvas.getAllByText('Approval recorded: 1 of 2.')).toHaveLength(2))
    await expect(approveReversal.mock.lastCall?.[0]).toBe(args.requestId)
    await expect(approveReversal.mock.lastCall?.[1]).not.toHaveProperty('note')
    await expect(canvas.getByRole('button', { name: 'Approve' })).toHaveAttribute('aria-disabled', 'true')
  },
}

/** The second approval posts the reversal, and the note goes with it. */
export const ApprovingLast: Story = {
  parameters: mockApiClient({ approveReversal }),
  beforeEach: () => {
    approveReversal.mockReset()
    approveReversal.mockResolvedValue(
      reversalRequestFixture({
        status: ReversalRequestStatus.Posted,
        reversalId: transactionIdSchema.parse('txn-reversal-1'),
        decisions: [reversalApprovalFixture('Ben'), reversalApprovalFixture('Cy', 'Statement checked')],
      }),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Decision note' }), ' Statement checked ')
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))

    // The status region says it while the form is on screen; a toast says it once the refresh removes the form.
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Reversal posted as txn-reversal-1.'))
    await waitFor(() => expect(canvas.getAllByText('Reversal posted as txn-reversal-1.')).toHaveLength(2))
    await expect(approveReversal.mock.lastCall?.[1].note).toBe('Statement checked')
  },
}

/** Reject stays disabled until a note is typed, then closes the request. */
export const Rejecting: Story = {
  parameters: mockApiClient({ rejectReversal }),
  beforeEach: () => {
    rejectReversal.mockReset()
    rejectReversal.mockResolvedValue(reversalRequestFixture({ status: ReversalRequestStatus.Rejected }))
  },
  play: async ({ canvas, userEvent }) => {
    const reject = canvas.getByRole('button', { name: 'Reject' })

    await userEvent.click(reject)
    await expect(rejectReversal).not.toHaveBeenCalled()

    await userEvent.type(canvas.getByRole('textbox', { name: 'Decision note' }), 'The funding was right')
    await userEvent.click(reject)

    // The status region says it while the form is on screen; a toast says it once the refresh removes the form.
    await waitFor(() =>
      expect(canvas.getByRole('status')).toHaveTextContent('Reversal request closed. Nothing was posted.'),
    )
    await waitFor(() => expect(canvas.getAllByText('Reversal request closed. Nothing was posted.')).toHaveLength(2))
    await expect(rejectReversal.mock.lastCall?.[1].note).toBe('The funding was right')
  },
}

/** The requester tried to approve: the alert says why, and the form stays usable. */
export const Refused: Story = {
  parameters: mockApiClient({
    approveReversal: () =>
      Promise.reject(new ApiError(FORBIDDEN, 'forbidden', 'The requester of a reversal cannot approve it')),
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))

    await expect(await canvas.findByText('The requester of a reversal cannot approve it')).toBe(
      canvas.getByRole('alert'),
    )
    await expect(canvas.getByRole('button', { name: 'Approve' })).not.toHaveAttribute('aria-disabled')
  },
}

/** While the decision is on its way the status says so and both buttons are disabled. */
export const Sending: Story = {
  parameters: mockApiClient({ approveReversal: () => new Promise(() => undefined) }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))

    await expect(await canvas.findByText('Sending decision…')).toBe(canvas.getByRole('status'))
    await expect(canvas.getByRole('button', { name: 'Approve' })).toHaveAttribute('aria-disabled', 'true')
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
