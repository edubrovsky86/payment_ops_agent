import { useState, type ComponentProps } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { getRouter } from '@storybook/nextjs-vite/navigation.mock'
import { expect, fn, waitFor } from 'storybook/test'

import { mockApiClient } from '../../../../.storybook/mockApiClient'
import { PROPOSAL_CHANGED_ERROR_CODE } from '../../../../contract/api/caseActionApi'
import { CaseStatus } from '../../../../contract/cases/caseEnums'
import { ApprovalDecision } from '../../../../contract/gateway/proposal'
import { proposalIdSchema } from '../../../../contract/ids/entityIds'
import { ApiError } from '../../../api-client/ApiError'
import { buildCaseDetail } from './caseDetailData'
import { ApprovalControls } from './ApprovalControls'
import { Button } from '../../../components/ui/Button'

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

    await expect(reject).toHaveAttribute('aria-disabled', 'true')
    await expect(reject).toHaveAccessibleDescription('Optional to approve, required to reject.')

    await userEvent.type(canvas.getByRole('textbox', { name: 'Review note' }), '   ')
    await expect(reject).toHaveAttribute('aria-disabled', 'true')

    await userEvent.type(canvas.getByRole('textbox', { name: 'Review note' }), 'Wrong beneficiary')
    await expect(reject).not.toHaveAttribute('aria-disabled')
  },
}

/** The gateway policy blocks approving: Approve is disabled and says why. */
export const ApproveBlocked: Story = {
  args: { approveBlockedReason: 'The amount is above the return limit' },
  play: async ({ canvas }) => {
    const approve = canvas.getByRole('button', { name: 'Approve' })

    await expect(approve).toHaveAttribute('aria-disabled', 'true')
    await expect(approve).toHaveAccessibleDescription('Approve is disabled: The amount is above the return limit')
  },
}

/** What the client says when a request may not have reached the server. */
const NETWORK_FAILURE_MESSAGE = 'The request failed. Please try again.'

/** Records the approvals sent; each story that uses it sets what it answers in `beforeEach`. */
const approveSpy = fn<ApiClient['approveCase']>()

/** Records the rejections sent; each story that uses it sets what it answers in `beforeEach`. */
const rejectSpy = fn<ApiClient['rejectCase']>()

/** Answers the approval `Approving` holds, so its play function sees the sending state first. */
let finishApproval: (detail: CaseDetail) => void = () => undefined

/** The viewer wrote this proposal: Approve says why it is disabled, and Reject withdraws it. */
export const OwnProposal: Story = {
  args: { approveBlockedReason: 'You proposed this, so another reviewer must approve it', ownProposal: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Approve' })).toHaveAccessibleDescription(
      'Approve is disabled: You proposed this, so another reviewer must approve it',
    )
    await expect(canvas.getByRole('button', { name: 'Withdraw proposal' })).toHaveAccessibleDescription(
      'Required to withdraw.',
    )
    await expect(canvas.queryByRole('button', { name: 'Reject' })).toBeNull()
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

/** Approving: the status says the decision is on its way, then what it did. The controls stay disabled after. */
export const Approving: Story = {
  parameters: mockApiClient({ approveCase: approveSpy }),
  beforeEach: () => {
    approveSpy.mockReset()
    approveSpy.mockImplementation(() => new Promise<CaseDetail>((resolve) => (finishApproval = resolve)))
  },
  play: async ({ args, canvas, userEvent }) => {
    const status = canvas.getByRole('status')

    await expect(status).toBeEmptyDOMElement()
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))

    await expect(status).toHaveTextContent('Sending decision…')
    await expect(canvas.getByRole('button', { name: 'Approve' })).toHaveAttribute('aria-disabled', 'true')
    await expect(approveSpy).toHaveBeenCalledOnce()
    await expect(withoutKey(approveSpy.mock.lastCall?.[1])).toStrictEqual({
      proposalId: args.proposal.id,
    })

    finishApproval(closed)

    await expect(await canvas.findByText('Decision recorded. Case is now Closed.')).toBe(status)
    await expect(canvas.getByRole('button', { name: 'Approve' })).toHaveAttribute('aria-disabled', 'true')
    await expect(canvas.getByRole('textbox', { name: 'Review note' })).toBeDisabled()
  },
}

/** Rejecting sends the note. */
export const Rejecting: Story = {
  parameters: mockApiClient({ rejectCase: rejectSpy }),
  beforeEach: () => {
    rejectSpy.mockReset()
    rejectSpy.mockResolvedValue(closed)
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Review note' }), ' Wrong beneficiary ')
    await userEvent.click(canvas.getByRole('button', { name: 'Reject' }))

    await expect(await canvas.findByText('Decision recorded. Case is now Closed.')).toBeVisible()
    await expect(rejectSpy.mock.lastCall?.[0]).toBe(args.caseId)
    await expect(withoutKey(rejectSpy.mock.lastCall?.[1])).toStrictEqual({
      proposalId: args.proposal.id,
      note: 'Wrong beneficiary',
    })
  },
}

/** Approving with a note: the trimmed note goes with the approval, so the audit trail shows it. */
export const ApprovingWithNote: Story = {
  parameters: mockApiClient({ approveCase: approveSpy }),
  beforeEach: () => {
    approveSpy.mockReset()
    approveSpy.mockResolvedValue(closed)
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Review note' }), ' Called the customer ')
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))

    await expect(await canvas.findByText('Decision recorded. Case is now Closed.')).toBeVisible()
    await expect(withoutKey(approveSpy.mock.lastCall?.[1])).toStrictEqual({
      proposalId: args.proposal.id,
      note: 'Called the customer',
    })
  },
}

/** What the API says when another reviewer's edit superseded the proposal on screen. */
const PROPOSAL_CHANGED_MESSAGE =
  'The proposal changed since you opened it (it is now superseded). Review the current proposal.'

/**
 * Another reviewer edited the proposal meanwhile: nothing is approved, the alert says so, and a button reloads the
 * case to show the current proposal.
 */
export const ProposalChanged: Story = {
  parameters: mockApiClient({
    approveCase: () => Promise.reject(new ApiError(CONFLICT, PROPOSAL_CHANGED_ERROR_CODE, PROPOSAL_CHANGED_MESSAGE)),
  }),
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByRole('button', { name: 'Show the current proposal' })).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))

    await expect(await canvas.findByText(PROPOSAL_CHANGED_MESSAGE)).toBe(canvas.getByRole('alert'))
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()

    await userEvent.click(canvas.getByRole('button', { name: 'Show the current proposal' }))
    await expect(getRouter().refresh).toHaveBeenCalled()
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
    await expect(canvas.getByRole('button', { name: 'Approve' })).not.toHaveAttribute('aria-disabled')
  },
}

/** A failure that may not have reached the server is retried with the same key, so the gateway decides once. */
export const ApproveRetryReusesKey: Story = {
  parameters: mockApiClient({ approveCase: approveSpy }),
  beforeEach: () => {
    approveSpy.mockReset()
    approveSpy.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(closed)
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent(NETWORK_FAILURE_MESSAGE))
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Decision recorded.'))

    const [first, retry] = approveSpy.mock.calls.map(([, request]) => request.idempotencyKey)
    await expect(first).toEqual(expect.any(String))
    await expect(retry).toBe(first)
  },
}

/** The gateway's refusal is definitive, so the next approval is a new request with a new key. */
export const ApproveAfterRefusalGetsNewKey: Story = {
  parameters: mockApiClient({ approveCase: approveSpy }),
  beforeEach: () => {
    approveSpy.mockReset()
    approveSpy
      .mockRejectedValueOnce(new ApiError(CONFLICT, 'conflict', 'The proposal changed.'))
      .mockResolvedValueOnce(closed)
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent('The proposal changed.'))
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Decision recorded.'))

    const [first, next] = approveSpy.mock.calls.map(([, request]) => request.idempotencyKey)
    await expect(next).toEqual(expect.any(String))
    await expect(next).not.toBe(first)
  },
}

/** A different note is a different request: after a network failure it still gets a new key. */
export const RejectWithNewNoteGetsNewKey: Story = {
  parameters: mockApiClient({ rejectCase: rejectSpy }),
  beforeEach: () => {
    rejectSpy.mockReset()
    rejectSpy.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(closed)
  },
  play: async ({ canvas, userEvent }) => {
    const note = canvas.getByRole('textbox', { name: 'Review note' })

    await userEvent.type(note, 'Wrong beneficiary')
    await userEvent.click(canvas.getByRole('button', { name: 'Reject' }))
    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent(NETWORK_FAILURE_MESSAGE))

    await userEvent.clear(note)
    await userEvent.type(note, 'Duplicate payment')
    await userEvent.click(canvas.getByRole('button', { name: 'Reject' }))
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Decision recorded.'))

    const [first, second] = rejectSpy.mock.calls.map(([, request]) => request)
    await expect(first?.note).toBe('Wrong beneficiary')
    await expect(second?.note).toBe('Duplicate payment')
    await expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey)
  },
}

/** A sent decision without its idempotency key, which is random: the key is checked by the retry stories. */
function withoutKey(request: { readonly idempotencyKey: string } | undefined): object | undefined {
  if (request === undefined) return undefined
  const { idempotencyKey: _key, ...rest } = request

  return rest
}

/** The edited proposal the page shows after "Show the current proposal". */
const editedProposal = { ...detail.proposal!, id: proposalIdSchema.parse('prop-2') }

/** The controls inside a page whose proposal can be replaced, as a refresh replaces it. */
function ReloadedControls(props: ComponentProps<typeof ApprovalControls>) {
  const [proposal, setProposal] = useState(props.proposal)

  return (
    <>
      <ApprovalControls {...props} proposal={proposal} />
      <Button type="button" onClick={() => setProposal(editedProposal)}>
        Simulate the refresh
      </Button>
    </>
  )
}

/**
 * After the refresh shows the edited proposal, the old refusal and note are gone and the new one can be decided;
 * while that decision is on its way, the old refusal does not come back.
 */
export const ProposalChangedThenReloaded: Story = {
  render: (args) => <ReloadedControls {...args} />,
  parameters: mockApiClient({ approveCase: approveSpy }),
  beforeEach: () => {
    approveSpy.mockReset()
    approveSpy
      .mockRejectedValueOnce(new ApiError(CONFLICT, PROPOSAL_CHANGED_ERROR_CODE, PROPOSAL_CHANGED_MESSAGE))
      .mockImplementationOnce(() => new Promise<CaseDetail>((resolve) => (finishApproval = resolve)))
  },
  play: async ({ canvas, userEvent }) => {
    const note = canvas.getByRole('textbox', { name: 'Review note' })

    await userEvent.type(note, 'Looks right')
    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))
    await userEvent.click(await canvas.findByRole('button', { name: 'Show the current proposal' }))

    await userEvent.click(canvas.getByRole('button', { name: 'Simulate the refresh' }))

    await waitFor(() => expect(canvas.getByRole('alert')).toBeEmptyDOMElement())
    await expect(canvas.queryByRole('button', { name: 'Show the current proposal' })).toBeNull()
    await expect(note).toHaveValue('')

    await userEvent.click(canvas.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Sending decision…'))
    await expect(canvas.getByRole('alert')).toBeEmptyDOMElement()
    await expect(canvas.queryByRole('button', { name: 'Show the current proposal' })).toBeNull()

    finishApproval(closed)

    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Decision recorded.'))
    await expect(withoutKey(approveSpy.mock.lastCall?.[1])).toStrictEqual({ proposalId: editedProposal.id })
  },
}
