import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, waitFor } from 'storybook/test'

import { mockApiClient } from '../../../../.storybook/mockApiClient'
import { HttpStatus } from '../../../../contract/api/httpStatus'
import type { LoadDemoBatchResponse } from '../../../../contract/api'
import { ApiError } from '../../../api-client/ApiError'
import { DemoBatchControl } from './DemoBatchControl'

const meta = {
  component: DemoBatchControl,
} satisfies Meta<typeof DemoBatchControl>

export default meta

type Story = StoryObj<typeof meta>

const RESULT: LoadDemoBatchResponse = { batchId: 'batch_story', paymentsCreated: 30 }

/** Answers the pending `loadDemoBatch` call, so the play function sees the loading state first. */
let answerLoad = (): void => undefined

export const Idle: Story = {
  parameters: mockApiClient({}),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Load demo batch' })).toBeEnabled()
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
    await expect(canvas.getByRole('alert')).toBeEmptyDOMElement()
  },
}

/** The button says it is loading and stays disabled, then the status region says how many payments were created. */
export const LoadsBatch: Story = {
  parameters: mockApiClient({
    loadDemoBatch: () =>
      new Promise((resolve) => {
        answerLoad = () => resolve(RESULT)
      }),
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Load demo batch' }))
    await expect(await canvas.findByRole('button', { name: 'Loading demo batch…' })).toBeDisabled()

    answerLoad()

    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('Created 30 payments.'))
    // Disabled a few seconds more, until the server's guard sees the new cases.
    await expect(canvas.getByRole('button', { name: 'Load demo batch' })).toBeDisabled()
  },
}

/** The open-case guard refused: its message shows as a warning. */
export const RefusedByGuard: Story = {
  parameters: mockApiClient({
    loadDemoBatch: () =>
      Promise.reject(
        new ApiError(HttpStatus.Conflict, 'too_many_open_cases', 'Too many cases are still new or processing.'),
      ),
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Load demo batch' }))
    await waitFor(() =>
      expect(canvas.getByRole('alert')).toHaveTextContent('Too many cases are still new or processing.'),
    )
    await expect(canvas.getByRole('button', { name: 'Load demo batch' })).toBeEnabled()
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
