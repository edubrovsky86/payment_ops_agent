import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'

import { mockApiClient } from '../../../../.storybook/mockApiClient'
import { CaseStatus } from '../../../../contract/cases/caseEnums'
import { ApprovalDecision } from '../../../../contract/gateway/proposal'
import { ApiError } from '../../../api-client/ApiError'
import { buildCaseDetail } from './caseDetailData'
import { ApprovalControls } from './ApprovalControls'

import type { CaseDetail } from '../../../../contract/api'
import type { ApiClient } from '../../../api-client/apiClient'

/** The status the API answers when the gateway refuses the decision. */
const CONFLICT = 409

const detail = buildCaseDetail()
const closed = buildCaseDetail({ status: CaseStatus.Closed })

const meta = {
  component: ApprovalControls,
  args: { caseId: detail.summary.id, proposal: detail.proposal!, approveBlockedReason: null },
} satisfies Meta<typeof ApprovalControls>

export default meta

type Story = StoryObj<typeof meta>

/** Reject stays disabled until the note says why. */
export const RejectNeedsANote: Story = {
  play: async ({ canvas, userEvent }) => {
    const reject = canvas.getByRole('button', { name: 'Reject' })

    await expect(reject).toBeDisabled()
    await expect(reject).toHaveAccessibleDescription('A note is required to reject.')

    await userEvent.type(canvas.getByRole('textbox', { name: 'Rejection note' }), '   ')
    await expect(reject).toBeDisabled()

    await userEvent.type(canvas.getByRole('textbox', { name: 'Rejection note' }), 'Wrong beneficiary')
    await expect(reject).toBeEnabled()
  },
}

/** The gateway policy blocks approving: Approve is disabled and says why. */
export const ApproveBlocked: Story = {
  args: { approveBlockedReason: 'The amount is above the return limit' },
  play: async ({ canvas }) => {
    const approve = canvas.getByRole('button', { name: 'Approve' })

    await expect(approve).toBeDisabled()
    await expect(approve).toHaveAccessibleDescription('Approve is disabled: The amount is above the return limit')
  },
}

/** A large amount: one of two approvals is in. */
export const SecondApproval: Story = {
  args: {
    proposal: buildCaseDetail({
      approvalsRequired: 2,
      approvals: [{ reviewer: 'Ben', decision: ApprovalDecision.Approve, note: null, at: '2026-03-02T10:05:00.000Z' }],
    }).proposal!,
  },
}

let finishApproval: (detail: CaseDetail) => void = () => undefined
const approveCase = fn(() => new Promise<CaseDetail>((resolve) => (finishApproval = resolve)))

/** Approving: the status says the decision is on its way, then what it did. The controls stay disabled after. */
export const Approving: Story = {
  parameters: mockApiClient({ approveCase }),
  play: async ({ canvas, userEvent }) => {
    const status = canvas.getByRole('status')

    await expect(status).toBeEmptyDOMElement()
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))

    await expect(status).toHaveTextContent('Sending decision…')
    await expect(canvas.getByRole('button', { name: 'Approve' })).toBeDisabled()
    await expect(approveCase).toHaveBeenCalledOnce()

    finishApproval(closed)

    await expect(await canvas.findByText('Decision recorded. Case is now Closed.')).toBe(status)
    await expect(canvas.getByRole('button', { name: 'Approve' })).toBeDisabled()
    await expect(canvas.getByRole('textbox', { name: 'Rejection note' })).toBeDisabled()
  },
}

const rejectCase = fn<ApiClient['rejectCase']>(() => Promise.resolve(closed))

/** Rejecting sends the note. */
export const Rejecting: Story = {
  parameters: mockApiClient({ rejectCase }),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Rejection note' }), ' Wrong beneficiary ')
    await userEvent.click(canvas.getByRole('button', { name: 'Reject' }))

    await expect(await canvas.findByText('Decision recorded. Case is now Closed.')).toBeVisible()
    await expect(rejectCase.mock.lastCall?.[0]).toBe(args.caseId)
    await expect(rejectCase.mock.lastCall?.[1].note).toBe('Wrong beneficiary')
  },
}

/** The gateway refused: the alert says why and the controls are usable again. */
export const Failed: Story = {
  parameters: mockApiClient({
    approveCase: () => Promise.reject(new ApiError(CONFLICT, 'conflict', 'The proposal was already decided.')),
  }),
  play: async ({ canvas, userEvent }) => {
    const alert = canvas.getByRole('alert')

    await expect(alert).toBeEmptyDOMElement()
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))

    await expect(await canvas.findByText('The proposal was already decided.')).toBe(alert)
    await expect(canvas.getByRole('button', { name: 'Approve' })).toBeEnabled()
  },
}
