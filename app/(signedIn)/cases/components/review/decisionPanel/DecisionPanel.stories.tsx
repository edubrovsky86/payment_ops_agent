import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { getRouter } from '@storybook/nextjs-vite/navigation.mock'
import { expect, fn, waitFor, within } from 'storybook/test'

import { mockApiClient } from '../../../../../../.storybook/mockApiClient'
import { PROPOSAL_CHANGED_ERROR_CODE } from '../../../../../../contract/api/caseActionApi.types'
import { CaseRoute, CaseStatus, FixAction } from '../../../../../../contract/cases/case.enums'
import { ApprovalDecision } from '../../../../../../contract/gateway/proposal.types'
import { proposalIdSchema } from '../../../../../../contract/ids/entityIds.types'
import { ApiError } from '../../../../../apiClient/api.errors'
import { Button } from '../../../../../components/ui/Button'
import { Toaster } from '../../../../../components/ui/Toaster'
import { toast } from 'sonner'
import { approvalsSentence } from '../decisionSummary/approvalsSentence'
import { customerMessage, fixTitle } from '../decisionSummary/decisionSummary'
import { fixChanges } from '../decisionSummary/fixChanges'
import { postingLines } from '../decisionSummary/postingLines'
import { proposedBy } from '../decisionSummary/proposedBy'
import { buildCaseDetail, RETURN_TO_SENDER } from '../../detail/caseDetailData'
import { DecisionPanel, type DecisionPanelProps } from './DecisionPanel'

import type { CaseDetail, ProposalView } from '../../../../../../contract/api/caseDetailApi.types'
import type { ApiClient } from '../../../../../apiClient/apiClient/apiClient'

/** The status the API answers when the gateway refuses the decision. */
const CONFLICT = 409
/** What the client says when a request may not have reached the server. */
const NETWORK_FAILURE_MESSAGE = 'The request failed. Please try again.'
/** What the API says when another reviewer's edit superseded the proposal on screen. */
const PROPOSAL_CHANGED_MESSAGE =
  'The proposal changed since you opened it (it is now superseded). Review the current proposal.'

const detail = buildCaseDetail()
const closed = buildCaseDetail({ status: CaseStatus.Closed })

/** The panel's props for a case, worded as the case page words them. */
function panelProps(caseDetail: CaseDetail, viewer = 'Rhea'): DecisionPanelProps {
  const view = caseDetail.proposal!

  return {
    caseId: caseDetail.summary.id,
    proposal: view,
    wording: {
      title: fixTitle(view.proposal, caseDetail.evidence),
      proposedBy: proposedBy(view),
      postings: caseDetail.ledgerPreview ? postingLines(caseDetail.ledgerPreview, caseDetail.evidence) : [],
      changes: fixChanges(view.proposal, caseDetail.evidence),
      customerMessage: customerMessage(view.proposal),
      approvals: approvalsSentence({ view, route: CaseRoute.Rules, viewer, viewerMayApprove: true }),
    },
    approveBlockedReason: null,
    ownProposal: false,
    edit: { route: caseDetail.summary.route, actions: caseDetail.reviewerActions, rail: caseDetail.summary.rail },
  }
}

const base = panelProps(detail)

const meta = {
  component: DecisionPanel,
  args: base,
  // The confirmation after a decision is a toast, so the stories mount where toasts appear.
  // Toasts outlive a story; each story starts without the previous one's.
  beforeEach: () => {
    toast.dismiss()
  },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
} satisfies Meta<typeof DecisionPanel>

export default meta

type Story = StoryObj<typeof meta>

/** One approval needed: the fix as a sentence, what leaves and enters, and who must approve. */
export const OneApproval: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Return 310.50 EUR to Acme GmbH' })).toBeVisible()
    await expect(canvas.getByText('Proposed by the rules, high confidence')).toBeVisible()
    await expect(canvas.getByText('SEPA suspense')).toBeVisible()
    await expect(canvas.getByText('One operations specialist must approve this return.')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Approve return' })).not.toHaveAttribute('aria-disabled')
  },
}

/** A large amount: two approvals, and the reader would be the first. */
export const FirstOfTwo: Story = {
  args: {
    wording: {
      ...base.wording,
      approvals: 'Two operations specialists must approve this return. You would be the first.',
    },
  },
}

const halfApproved: ProposalView = {
  ...detail.proposal!,
  approvalsRequired: 2,
  approvals: [{ reviewer: 'Ana', decision: ApprovalDecision.Approve, note: null, at: '2026-03-02T10:05:00.000Z' }],
}

/** One of two approvals is in. */
export const SecondOfTwo: Story = {
  args: {
    wording: {
      ...base.wording,
      approvals: approvalsSentence({
        view: halfApproved,
        route: CaseRoute.Rules,
        viewer: 'Rhea',
        viewerMayApprove: true,
      }),
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Ana approved. One more operations specialist must approve it.')).toBeVisible()
  },
}

/** Policy blocks the fix: no approvals sentence, and Approve says why it is disabled. */
export const PolicyBlocked: Story = {
  args: {
    wording: { ...base.wording, approvals: null },
    approveBlockedReason: 'The policy blocks this fix: Amount is above the return limit.',
  },
  play: async ({ canvas }) => {
    const approve = canvas.getByRole('button', { name: 'Approve return' })

    await expect(approve).toHaveAttribute('aria-disabled', 'true')
    await expect(approve).toHaveAccessibleDescription('The policy blocks this fix: Amount is above the return limit.')
  },
}

/** The reader wrote this proposal: Approve says why it is disabled, and rejecting is a withdrawal. */
export const OwnProposal: Story = {
  args: {
    wording: { ...base.wording, proposedBy: 'Proposed by Rhea, high confidence' },
    approveBlockedReason: 'You proposed this fix, so someone else must approve it.',
    ownProposal: true,
  },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('button', { name: 'Approve return' })).toHaveAccessibleDescription(
      'You proposed this fix, so someone else must approve it.',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Withdraw' }))
    await expect(canvas.getByRole('textbox', { name: 'Why are you withdrawing it?' })).toHaveFocus()
  },
}

/** Reject asks why in a second step: the final Reject waits for a reason, and Cancel goes back. */
export const RejectAsksWhy: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Reject' }))

    const reason = canvas.getByRole('textbox', { name: 'Why are you rejecting this?' })
    const reject = canvas.getByRole('button', { name: 'Reject' })

    await expect(reason).toHaveFocus()
    await expect(reject).toHaveAttribute('aria-disabled', 'true')
    await expect(reject).toHaveAccessibleDescription(
      'Required. The case moves to Escalated, so someone can choose a different fix.',
    )
    await userEvent.type(reason, '   ')
    await expect(reject).toHaveAttribute('aria-disabled', 'true')
    await userEvent.type(reason, 'Wrong beneficiary')
    await expect(reject).not.toHaveAttribute('aria-disabled')

    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }))
    await expect(canvas.getByRole('button', { name: 'Approve return' })).toBeVisible()
  },
}

/** Edit opens the proposal editor in a dialog, and Escape closes it. */
export const EditOpensDialog: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }))

    const dialog = await waitFor(() =>
      within(canvasElement.ownerDocument.body).getByRole('dialog', { name: 'Change the proposed fix' }),
    )

    await expect(within(dialog).getByRole('form', { name: 'Edit proposal' })).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(canvasElement.ownerDocument.querySelector('[role="dialog"]')).toBeNull())
    await expect(canvas.getByRole('button', { name: 'Edit' })).toHaveFocus()
  },
}

/** Records the edited proposals sent; each story that uses it sets what it answers in `beforeEach`. */
const submitSpy = fn<ApiClient['submitProposal']>()

/** Waits until the newest toast with this text is on screen (it fades in; an older one may still be leaving). */
async function expectToast(canvas: { getAllByText: (text: string) => HTMLElement[] }, text: string): Promise<void> {
  await waitFor(() => expect(canvas.getAllByText(text).at(-1)).toBeVisible())
}

/** Saving in the dialog sends the proposal it edits, closes, a toast confirms the save, and focus is back on Edit. */
export const SaveInDialog: Story = {
  parameters: mockApiClient({ submitProposal: submitSpy }),
  beforeEach: () => {
    submitSpy.mockReset()
    submitSpy.mockResolvedValue(detail)
  },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }))
    const body = within(canvasElement.ownerDocument.body)

    await userEvent.click(await body.findByRole('button', { name: 'Save proposal' }))

    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull())
    await expectToast(canvas, 'Proposal saved. Approvals start again.')
    await expect(submitSpy).toHaveBeenCalledOnce()
    await expect(submitSpy.mock.lastCall?.[1].replacesProposalId).toBe(args.proposal.id)
    await expect(canvas.getByRole('button', { name: 'Edit' })).toHaveFocus()
  },
}

/** An edit refused because someone replaced the proposal meanwhile offers to show the current one. */
export const EditRefusedProposalChanged: Story = {
  parameters: mockApiClient({ submitProposal: submitSpy }),
  beforeEach: () => {
    submitSpy.mockReset()
    submitSpy.mockRejectedValue(new ApiError(CONFLICT, PROPOSAL_CHANGED_ERROR_CODE, PROPOSAL_CHANGED_MESSAGE))
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }))
    const body = within(canvasElement.ownerDocument.body)

    await userEvent.click(await body.findByRole('button', { name: 'Save proposal' }))

    const dialog = body.getByRole('dialog', { name: 'Change the proposed fix' })

    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent(PROPOSAL_CHANGED_MESSAGE))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Show the current proposal' }))
    await expect(getRouter().refresh).toHaveBeenCalled()
  },
}

/** Answers a save a story holds, so its play function sees the saving state first. */
let finishSave: (after: CaseDetail) => void = () => undefined

/** While a save is on its way the dialog says so and Escape doesn't close it, so a retry can't store a second one. */
export const SavingKeepsDialogOpen: Story = {
  parameters: mockApiClient({ submitProposal: submitSpy }),
  beforeEach: () => {
    submitSpy.mockReset()
    submitSpy.mockImplementation(() => new Promise<CaseDetail>((resolve) => (finishSave = resolve)))
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }))
    const body = within(canvasElement.ownerDocument.body)

    await userEvent.click(await body.findByRole('button', { name: 'Save proposal' }))
    await userEvent.keyboard('{Escape}')

    const dialog = body.getByRole('dialog', { name: 'Change the proposed fix' })

    await expect(within(dialog).getByRole('status')).toHaveTextContent('Saving the proposal…')

    finishSave(detail)

    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull())
  },
}

const resend = buildCaseDetail({
  proposal: {
    ...RETURN_TO_SENDER,
    action: FixAction.ResendCorrected,
    params: { creditorAccount: 'FR7630006000011234567890189' },
    reasoning: 'The customer sent the right IBAN.',
  },
})

/** A resend shows the corrected account beside the one it replaces, before anyone approves it. */
export const ResendCorrected: Story = {
  args: panelProps(resend),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('New account')).toBeVisible()
    await expect(canvas.getByText('FR76')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Approve resend' })).toBeVisible()
  },
}

const requestInfo = buildCaseDetail({
  proposal: {
    ...RETURN_TO_SENDER,
    action: FixAction.RequestInfo,
    params: { message: 'Please confirm the beneficiary IBAN.' },
    reasoning: 'The name does not match the account.',
  },
})

const requestInfoProps = panelProps(requestInfo)

/** A request for information quotes the message approving will send, and posts no money (its dry run has no entries). */
export const RequestInfo: Story = {
  args: { ...requestInfoProps, wording: { ...requestInfoProps.wording, postings: [] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Please confirm the beneficiary IBAN.')).toBeVisible()
    await expect(canvas.getByText('The message approving sends to the customer.')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Approve request' })).toBeVisible()
    await expect(canvas.queryByLabelText('What the fix posts')).toBeNull()
  },
}

/** Records the approvals sent; each story that uses it sets what it answers in `beforeEach`. */
const approveSpy = fn<ApiClient['approveCase']>()

/** Records the rejections sent; each story that uses it sets what it answers in `beforeEach`. */
const rejectSpy = fn<ApiClient['rejectCase']>()

/** Answers an approval a story holds, so its play function sees the sending state first. */
let finishApproval: (after: CaseDetail) => void = () => undefined

/** A sent decision without its idempotency key, which is random: the key is checked by the retry stories. */
function withoutKey(request: { readonly idempotencyKey: string } | undefined): object | undefined {
  if (request === undefined) return undefined
  const { idempotencyKey: _key, ...rest } = request

  return rest
}

/** Approving: the status says it is on its way, then a toast says what it did, and the panel stays disabled. */
export const Approving: Story = {
  parameters: mockApiClient({ approveCase: approveSpy }),
  beforeEach: () => {
    approveSpy.mockReset()
    approveSpy.mockImplementation(() => new Promise<CaseDetail>((resolve) => (finishApproval = resolve)))
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Approve return' }))

    await expect(canvas.getByRole('status')).toHaveTextContent('Sending decision…')
    await expect(canvas.getByRole('button', { name: 'Approve return' })).toHaveAttribute('aria-disabled', 'true')
    await expect(withoutKey(approveSpy.mock.lastCall?.[1])).toStrictEqual({ proposalId: args.proposal.id })

    finishApproval(closed)

    await expectToast(canvas, 'Return approved and carried out.')
    await expect(canvas.getByRole('button', { name: 'Approve return' })).toHaveAttribute('aria-disabled', 'true')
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
    await userEvent.type(canvas.getByRole('textbox', { name: 'Note (optional)' }), ' Called the customer ')
    await userEvent.click(canvas.getByRole('button', { name: 'Approve return' }))

    await expectToast(canvas, 'Return approved and carried out.')
    await expect(withoutKey(approveSpy.mock.lastCall?.[1])).toStrictEqual({
      proposalId: args.proposal.id,
      note: 'Called the customer',
    })
  },
}

/** Rejecting sends the trimmed reason, and the toast says the case is escalated. */
export const Rejecting: Story = {
  parameters: mockApiClient({ rejectCase: rejectSpy }),
  beforeEach: () => {
    rejectSpy.mockReset()
    rejectSpy.mockResolvedValue(buildCaseDetail({ status: CaseStatus.Escalated }))
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Reject' }))
    await userEvent.type(canvas.getByRole('textbox', { name: 'Why are you rejecting this?' }), ' Wrong beneficiary ')
    await userEvent.click(canvas.getByRole('button', { name: 'Reject' }))

    await waitFor(() =>
      expect(
        canvas.getByText('Return rejected. The case is escalated so someone can choose a different fix.'),
      ).toBeVisible(),
    )
    await expect(rejectSpy.mock.lastCall?.[0]).toBe(args.caseId)
    await expect(withoutKey(rejectSpy.mock.lastCall?.[1])).toStrictEqual({
      proposalId: args.proposal.id,
      note: 'Wrong beneficiary',
    })
  },
}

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
    await userEvent.click(canvas.getByRole('button', { name: 'Approve return' }))

    await expect(await canvas.findByText(PROPOSAL_CHANGED_MESSAGE)).toBe(canvas.getByRole('alert'))
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()

    await userEvent.click(canvas.getByRole('button', { name: 'Show the current proposal' }))
    await expect(getRouter().refresh).toHaveBeenCalled()
  },
}

/** The gateway refused: the alert says why and the panel is usable again. */
export const Failed: Story = {
  parameters: mockApiClient({
    approveCase: () => Promise.reject(new ApiError(CONFLICT, 'conflict', 'The proposal was already decided.')),
  }),
  play: async ({ canvas, userEvent }) => {
    const alert = canvas.getByRole('alert')

    await expect(alert).toBeEmptyDOMElement()
    await userEvent.click(canvas.getByRole('button', { name: 'Approve return' }))

    await expect(await canvas.findByText('The proposal was already decided.')).toBe(alert)
    await expect(canvas.getByRole('button', { name: 'Approve return' })).not.toHaveAttribute('aria-disabled')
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
    await userEvent.click(canvas.getByRole('button', { name: 'Approve return' }))
    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent(NETWORK_FAILURE_MESSAGE))
    await userEvent.click(canvas.getByRole('button', { name: 'Approve return' }))
    await expectToast(canvas, 'Return approved and carried out.')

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
    await userEvent.click(canvas.getByRole('button', { name: 'Approve return' }))
    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent('The proposal changed.'))
    await userEvent.click(canvas.getByRole('button', { name: 'Approve return' }))
    await expectToast(canvas, 'Return approved and carried out.')

    const [first, next] = approveSpy.mock.calls.map(([, request]) => request.idempotencyKey)
    await expect(next).toEqual(expect.any(String))
    await expect(next).not.toBe(first)
  },
}

/** A different reason is a different request: after a network failure it still gets a new key. */
export const RejectWithNewReasonGetsNewKey: Story = {
  parameters: mockApiClient({ rejectCase: rejectSpy }),
  beforeEach: () => {
    rejectSpy.mockReset()
    rejectSpy.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(closed)
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Reject' }))
    const reason = canvas.getByRole('textbox', { name: 'Why are you rejecting this?' })

    await userEvent.type(reason, 'Wrong beneficiary')
    await userEvent.click(canvas.getByRole('button', { name: 'Reject' }))
    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent(NETWORK_FAILURE_MESSAGE))

    await userEvent.clear(reason)
    await userEvent.type(reason, 'Duplicate payment')
    await userEvent.click(canvas.getByRole('button', { name: 'Reject' }))
    await waitFor(() => expect(rejectSpy).toHaveBeenCalledTimes(2))

    const [first, second] = rejectSpy.mock.calls.map(([, request]) => request)
    await expect(first?.note).toBe('Wrong beneficiary')
    await expect(second?.note).toBe('Duplicate payment')
    await expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey)
  },
}

/** The edited proposal the page shows after "Show the current proposal". */
const editedProposalId = proposalIdSchema.parse('prop-2')

/** The panel as a refresh updates it: the same panel, given the edited proposal. Its form starts again by itself. */
function ReloadedPanel(props: DecisionPanelProps) {
  const [proposal, setProposal] = useState(props.proposal)

  return (
    <>
      <DecisionPanel {...props} proposal={proposal} />
      <Button type="button" onClick={() => setProposal({ ...props.proposal, id: editedProposalId })}>
        Simulate the refresh
      </Button>
    </>
  )
}

/**
 * After the refresh shows the edited proposal, the old refusal and note are gone and the new one can be decided; the
 * decision names the new proposal.
 */
export const ProposalChangedThenReloaded: Story = {
  render: (args) => <ReloadedPanel {...args} />,
  parameters: mockApiClient({ approveCase: approveSpy }),
  beforeEach: () => {
    approveSpy.mockReset()
    approveSpy
      .mockRejectedValueOnce(new ApiError(CONFLICT, PROPOSAL_CHANGED_ERROR_CODE, PROPOSAL_CHANGED_MESSAGE))
      .mockResolvedValueOnce(closed)
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Note (optional)' }), 'Looks right')
    await userEvent.click(canvas.getByRole('button', { name: 'Approve return' }))
    await canvas.findByRole('button', { name: 'Show the current proposal' })

    await userEvent.click(canvas.getByRole('button', { name: 'Simulate the refresh' }))

    await expect(canvas.getByRole('alert')).toBeEmptyDOMElement()
    await expect(canvas.queryByRole('button', { name: 'Show the current proposal' })).toBeNull()
    await expect(canvas.getByRole('textbox', { name: 'Note (optional)' })).toHaveValue('')

    await userEvent.click(canvas.getByRole('button', { name: 'Approve return' }))
    await expectToast(canvas, 'Return approved and carried out.')
    await expect(withoutKey(approveSpy.mock.lastCall?.[1])).toStrictEqual({ proposalId: editedProposalId })
  },
}
