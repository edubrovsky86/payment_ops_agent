import { RailName } from '../../../../../../contract/rails/railTypes'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, within } from 'storybook/test'

import { mockApiClient } from '../../../../../../.storybook/mockApiClient'
import { CaseRoute, CaseStatus, FixAction } from '../../../../../../contract/cases/case.enums'
import { ApiError } from '../../../../../apiClient/api.errors'
import { SANCTIONS_HOLD_ACTIONS } from '../../../../../../contract/gateway/routeActions'
import { buildCaseDetail } from '../../detail/caseDetailData'
import { ProposalEditor } from './ProposalEditor'

import type { ApiClient } from '../../../../../apiClient/apiClient/apiClient'

/** The status the API answers when the gateway refuses the proposal. */
const UNPROCESSABLE = 422

const open = buildCaseDetail({ route: CaseRoute.Agent })
const regulatory = buildCaseDetail({ route: CaseRoute.Compliance, status: CaseStatus.Escalated, proposal: null })
const sanctions = buildCaseDetail({
  route: CaseRoute.Compliance,
  status: CaseStatus.Escalated,
  proposal: null,
  reviewerActions: SANCTIONS_HOLD_ACTIONS,
})

const meta = {
  component: ProposalEditor,
  args: {
    caseId: open.summary.id,
    route: open.summary.route,
    actions: open.reviewerActions,
    current: open.proposal,
    rail: open.summary.rail,
  },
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
    // A SEPA payment has no network to correct.
    await expect(canvas.queryByRole('textbox', { name: 'Network' })).toBeNull()

    await userEvent.selectOptions(action, 'Request information')
    await expect(canvas.getByRole('textbox', { name: 'Message to the customer' })).toBeVisible()
    await expect(canvas.queryByRole('textbox', { name: 'Corrected beneficiary name' })).toBeNull()
  },
}

/** A stablecoin payment: a resend can also correct the network. */
export const StablecoinResend: Story = {
  args: { rail: RailName.Stablecoin },
  play: async ({ canvas, userEvent }) => {
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Action' }), 'Resend with corrections')
    await expect(canvas.getByRole('textbox', { name: 'Network' })).toBeVisible()
  },
}

/** A new fix starts with nothing chosen, and saving asks for the fix first. */
export const NothingChosenYet: Story = {
  args: { current: null },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('combobox', { name: 'Action' })).toHaveValue('')
    await expect(canvas.getByRole('combobox', { name: 'Confidence' })).toHaveValue('')
    await userEvent.click(canvas.getByRole('button', { name: 'Save proposal' }))
    await expect(canvas.getByRole('alert')).toHaveTextContent('Choose a fix.')
  },
}

/** Records the proposals sent; the story that uses it sets its answer in `beforeEach`. */
const submitProposal = fn<ApiClient['submitProposal']>()

/** The options of the Action select, as a user reads them. */
function actionOptions(canvas: Parameters<NonNullable<Story['play']>>[0]['canvas']): (string | null)[] {
  return within(canvas.getByRole('combobox', { name: 'Action' }))
    .getAllByRole('option')
    .map((option) => option.textContent)
}

/**
 * An escalated regulatory compliance case (RR04): return or request information, no resend, and an incomplete form
 * is not sent.
 */
export const ProposeForRegulatoryCase: Story = {
  args: {
    caseId: regulatory.summary.id,
    route: regulatory.summary.route,
    actions: regulatory.reviewerActions,
    current: null,
    rail: RailName.Sepa,
  },
  parameters: mockApiClient({ submitProposal }),
  beforeEach: () => {
    submitProposal.mockReset()
    submitProposal.mockResolvedValue(open)
  },
  play: async ({ args, canvas, userEvent }) => {
    const alert = canvas.getByRole('alert')

    await expect(canvas.getByRole('form', { name: 'Propose a fix' })).toBeVisible()
    await expect(canvas.getByText(/asks the customer for documents/)).toBeVisible()
    await expect(actionOptions(canvas)).toStrictEqual(['Choose a fix', 'Return to sender', 'Request information'])

    await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Action' }), 'Request information')
    await userEvent.type(canvas.getByRole('textbox', { name: 'Message to the customer' }), 'Source of funds, please')
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Confidence' }), 'High')
    await userEvent.click(canvas.getByRole('button', { name: 'Save proposal' }))
    await expect(alert).toHaveTextContent('Say why this fix is right.')
    await expect(submitProposal).not.toHaveBeenCalled()

    await userEvent.type(canvas.getByRole('textbox', { name: 'Reasoning' }), 'RR04: documents needed')
    await userEvent.click(canvas.getByRole('button', { name: 'Save proposal' }))

    await expect(await canvas.findByText('Fix proposed. It now needs approval.')).toBe(canvas.getByRole('status'))
    await expect(alert).toBeEmptyDOMElement()
    await expect(submitProposal.mock.lastCall?.[0]).toBe(args.caseId)
    await expect(submitProposal.mock.lastCall?.[1].proposal).toMatchObject({
      action: FixAction.RequestInfo,
      params: { message: 'Source of funds, please' },
      reasoning: 'RR04: documents needed',
    })
  },
}

/** A sanctions match: the funds are held, and the only fix offered is returning a cleared false positive. */
export const ProposeForSanctionsHold: Story = {
  args: {
    caseId: sanctions.summary.id,
    route: sanctions.summary.route,
    actions: sanctions.reviewerActions,
    current: null,
    rail: RailName.Sepa,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Sanctions match: the funds stay held in suspense/)).toBeVisible()
    await expect(actionOptions(canvas)).toStrictEqual(['Choose a fix', 'Return to sender'])
    await expect(canvas.queryByRole('textbox', { name: 'Message to the customer' })).toBeNull()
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
