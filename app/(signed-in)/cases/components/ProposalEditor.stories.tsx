import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, within } from 'storybook/test'

import { mockApiClient } from '../../../../.storybook/mockApiClient'
import { CaseRoute, CaseStatus, FixAction } from '../../../../contract/cases/caseEnums'
import { ApiError } from '../../../api-client/ApiError'
import { buildCaseDetail } from './caseDetailData'
import { ProposalEditor } from './ProposalEditor'

import type { ApiClient } from '../../../api-client/apiClient'

/** The status the API answers when the gateway refuses the proposal. */
const UNPROCESSABLE = 422

const open = buildCaseDetail({ route: CaseRoute.Agent })
const escalated = buildCaseDetail({ route: CaseRoute.Compliance, status: CaseStatus.Escalated, proposal: null })

const meta = {
  component: ProposalEditor,
  args: { caseId: open.summary.id, route: open.summary.route, current: open.proposal },
} satisfies Meta<typeof ProposalEditor>

export default meta

type Story = StoryObj<typeof meta>

/** Editing the open proposal: the parameter fields follow the chosen action. */
export const FieldsFollowTheAction: Story = {
  play: async ({ canvas, userEvent }) => {
    const action = canvas.getByRole('combobox', { name: 'Action' })

    await expect(action).toHaveValue(FixAction.ReturnToSender)
    await expect(canvas.queryByRole('textbox', { name: 'Message to the customer' })).toBeNull()

    await userEvent.selectOptions(action, 'Resend with corrections')
    await expect(canvas.getByRole('textbox', { name: 'Corrected beneficiary name' })).toBeVisible()
    await expect(canvas.getByRole('textbox', { name: 'Corrected IBAN or wallet address' })).toBeVisible()
    await expect(canvas.getByRole('textbox', { name: 'Network (stablecoin)' })).toBeVisible()

    await userEvent.selectOptions(action, 'Request information')
    await expect(canvas.getByRole('textbox', { name: 'Message to the customer' })).toBeVisible()
    await expect(canvas.queryByRole('textbox', { name: 'Corrected beneficiary name' })).toBeNull()
  },
}

/** Records the proposals sent; the story that uses it sets its answer in `beforeEach`. */
const submitProposal = fn<ApiClient['submitProposal']>()

/**
 * An escalated compliance case: its funds stay held, so only request information is offered, and an incomplete form
 * is not sent.
 */
export const ProposeForEscalated: Story = {
  args: { caseId: escalated.summary.id, route: escalated.summary.route, current: null },
  parameters: mockApiClient({ submitProposal }),
  beforeEach: () => {
    submitProposal.mockReset()
    submitProposal.mockResolvedValue(open)
  },
  play: async ({ args, canvas, userEvent }) => {
    const alert = canvas.getByRole('alert')

    await expect(canvas.getByRole('heading', { name: 'Propose a fix' })).toBeVisible()
    await expect(canvas.getByText(/funds stay held in suspense/)).toBeVisible()
    const actions = within(canvas.getByRole('combobox', { name: 'Action' })).getAllByRole('option')
    await expect(actions.map((option) => option.textContent)).toStrictEqual(['Request information'])

    await userEvent.type(canvas.getByRole('textbox', { name: 'Message to the customer' }), 'Source of funds, please')
    await userEvent.click(canvas.getByRole('button', { name: 'Save proposal' }))
    await expect(alert).toHaveTextContent('Say why this fix is right.')
    await expect(submitProposal).not.toHaveBeenCalled()

    await userEvent.type(canvas.getByRole('textbox', { name: 'Reasoning' }), 'RR04: documents needed')
    await userEvent.click(canvas.getByRole('button', { name: 'Save proposal' }))

    await expect(await canvas.findByText('Proposal saved. Approvals start again.')).toBe(canvas.getByRole('status'))
    await expect(alert).toBeEmptyDOMElement()
    await expect(submitProposal.mock.lastCall?.[0]).toBe(args.caseId)
    await expect(submitProposal.mock.lastCall?.[1].proposal).toMatchObject({
      action: FixAction.RequestInfo,
      params: { message: 'Source of funds, please' },
      reasoning: 'RR04: documents needed',
    })
  },
}

/** The gateway refused the proposal: the alert says why, and the form keeps the chosen action. */
export const Failed: Story = {
  parameters: mockApiClient({
    submitProposal: () =>
      Promise.reject(new ApiError(UNPROCESSABLE, 'policy_blocked', 'This action is not allowed on this route.')),
  }),
  play: async ({ canvas, userEvent }) => {
    const action = canvas.getByRole('combobox', { name: 'Action' })

    await userEvent.selectOptions(action, 'Request information')
    await userEvent.type(canvas.getByRole('textbox', { name: 'Message to the customer' }), 'Please confirm the IBAN')
    await userEvent.click(canvas.getByRole('button', { name: 'Save proposal' }))

    await expect(await canvas.findByText('This action is not allowed on this route.')).toBe(canvas.getByRole('alert'))
    await expect(action).toHaveValue(FixAction.RequestInfo)
    await expect(canvas.getByRole('button', { name: 'Save proposal' })).not.toHaveAttribute('aria-disabled')
  },
}
