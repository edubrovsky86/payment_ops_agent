import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, waitFor } from 'storybook/test'

import { mockApiClient } from '../../../../.storybook/mock-api-client'
import { HttpStatus } from '../../../../contract/api/http-status.consts'
import type { LoadDemoBatchRequest, LoadDemoBatchResponse } from '../../../../contract/api/demo-api.types'
import { ApiError } from '../../../api-client/api.errors'
import { DemoBatchControl } from './demo-batch-control'

const meta = {
  component: DemoBatchControl,
} satisfies Meta<typeof DemoBatchControl>

export default meta

type Story = StoryObj<typeof meta>

const RESULT: LoadDemoBatchResponse = { batchId: 'batch_story', paymentsCreated: 30 }

/** The guard's refusal of a batch while too many cases are open. */
const GUARD_REFUSAL = new ApiError(
  HttpStatus.Conflict,
  'too_many_open_cases',
  'Too many cases are still new or processing.',
)

/** Records the batch ids sent; each story that uses it sets what it answers in `beforeEach`. */
const loadDemoBatch = fn<(request: LoadDemoBatchRequest) => Promise<LoadDemoBatchResponse>>()

/** The batch ids of the calls so far. */
function sentBatchIds(): (string | undefined)[] {
  return loadDemoBatch.mock.calls.map(([request]) => request.batchId)
}

/** Answers the call `LoadsBatch` holds, so its play function sees the loading state first. */
let answerLoad = (): void => undefined

export const Idle: Story = {
  parameters: mockApiClient({}),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Load demo batch' })).not.toHaveAttribute('aria-disabled')
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
    await expect(canvas.getByRole('alert')).toBeEmptyDOMElement()
  },
}

/** The button says it is loading and stays disabled, then the status region says how many payments were created. */
export const LoadsBatch: Story = {
  parameters: mockApiClient({ loadDemoBatch }),
  beforeEach: () => {
    loadDemoBatch.mockReset()
    loadDemoBatch.mockImplementation(
      () =>
        new Promise((resolve) => {
          answerLoad = () => resolve(RESULT)
        }),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Load demo batch' }))
    await expect(await canvas.findByRole('button', { name: 'Loading demo batch…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )

    answerLoad()

    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Created 30 payments.'))
    // Disabled a few seconds more, until the server's guard sees the new cases.
    await expect(canvas.getByRole('button', { name: 'Load demo batch' })).toHaveAttribute('aria-disabled', 'true')
  },
}

/** The open-case guard refused: its message shows as a warning. */
export const RefusedByGuard: Story = {
  parameters: mockApiClient({
    loadDemoBatch: () => Promise.reject(GUARD_REFUSAL),
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Load demo batch' }))
    await waitFor(() =>
      expect(canvas.getByRole('alert')).toHaveTextContent('Too many cases are still new or processing.'),
    )
    await expect(canvas.getByRole('button', { name: 'Load demo batch' })).not.toHaveAttribute('aria-disabled')
  },
}

export const Failed: Story = {
  parameters: mockApiClient({ loadDemoBatch: () => Promise.reject(new TypeError('fetch failed')) }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Load demo batch' }))
    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent('The request failed. Please try again.'))
  },
}

export const RefusedDark: Story = { ...RefusedByGuard, globals: { colorScheme: 'dark' } }

/** A failure that may not have reached the server is retried with the same batch id, so the batch is created once. */
export const RetryReusesBatchId: Story = {
  parameters: mockApiClient({ loadDemoBatch }),
  beforeEach: () => {
    loadDemoBatch.mockReset()
    loadDemoBatch.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(RESULT)
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Load demo batch' }))
    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent('The request failed. Please try again.'))
    await userEvent.click(canvas.getByRole('button', { name: 'Load demo batch' }))
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Created 30 payments.'))

    const [first, retry] = sentBatchIds()
    await expect(first).toEqual(expect.any(String))
    await expect(retry).toBe(first)
  },
}

/** The guard's refusal is definitive, so the next click is a new batch with a new id. */
export const ConflictGetsNewBatchId: Story = {
  parameters: mockApiClient({ loadDemoBatch }),
  beforeEach: () => {
    loadDemoBatch.mockReset()
    loadDemoBatch.mockRejectedValueOnce(GUARD_REFUSAL).mockResolvedValueOnce(RESULT)
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Load demo batch' }))
    await waitFor(() =>
      expect(canvas.getByRole('alert')).toHaveTextContent('Too many cases are still new or processing.'),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Load demo batch' }))
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Created 30 payments.'))

    const [first, next] = sentBatchIds()
    await expect(first).toEqual(expect.any(String))
    await expect(next).toEqual(expect.any(String))
    await expect(next).not.toBe(first)
  },
}
