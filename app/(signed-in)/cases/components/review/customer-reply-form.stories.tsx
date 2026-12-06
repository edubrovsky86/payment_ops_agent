import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'

import { mockApiClient } from '../../../../../.storybook/mock-api-client'
import { CaseStatus } from '../../../../../contract/cases/case-enums.consts'
import { ApiError } from '../../../../api-client/api.errors'
import { buildCaseDetail } from '../detail/case-detail-data'

import type { ApiClient } from '../../../../api-client/api-client/api-client'
import { CustomerReplyForm } from './customer-reply-form'

/** The status the API answers when it is down. */
const SERVICE_UNAVAILABLE = 503

const replied = buildCaseDetail({ status: CaseStatus.New })

const meta = {
  component: CustomerReplyForm,
  args: { caseId: replied.summary.id },
} satisfies Meta<typeof CustomerReplyForm>

export default meta

type Story = StoryObj<typeof meta>

/** Records the replies sent; the story that uses it sets its answer in `beforeEach`. */
const replyToCase = fn<ApiClient['replyToCase']>()

/** Send stays disabled until there is a reply; sending it records it and the form stays disabled. */
export const Sends: Story = {
  parameters: mockApiClient({ replyToCase }),
  beforeEach: () => {
    replyToCase.mockReset()
    replyToCase.mockResolvedValue(replied)
  },
  play: async ({ args, canvas, userEvent }) => {
    const send = canvas.getByRole('button', { name: 'Send reply' })
    const reply = canvas.getByRole('textbox', { name: 'Reply from the customer (simulated channel)' })

    await expect(send).toHaveAttribute('aria-disabled', 'true')
    await userEvent.type(reply, ' My new IBAN is DE02120300000000202051 ')
    await userEvent.click(send)

    await expect(await canvas.findByText('Reply recorded. The case goes back to the queue.')).toBe(
      canvas.getByRole('status'),
    )
    await expect(replyToCase.mock.lastCall?.[0]).toBe(args.caseId)
    await expect(replyToCase.mock.lastCall?.[1].text).toBe('My new IBAN is DE02120300000000202051')
    await expect(reply).toBeDisabled()
    await expect(send).toHaveAttribute('aria-disabled', 'true')
  },
}

/** The API failed: the alert says why and the reply can be sent again. */
export const Failed: Story = {
  parameters: mockApiClient({
    replyToCase: () => Promise.reject(new ApiError(SERVICE_UNAVAILABLE, 'unavailable', 'The service is unavailable.')),
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Reply from the customer (simulated channel)' }), 'Hello')
    await userEvent.click(canvas.getByRole('button', { name: 'Send reply' }))

    await expect(await canvas.findByText('The service is unavailable.')).toBe(canvas.getByRole('alert'))
    await expect(canvas.getByRole('button', { name: 'Send reply' })).not.toHaveAttribute('aria-disabled')
  },
}
