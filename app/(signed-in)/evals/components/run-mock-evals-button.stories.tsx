import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { getRouter } from '@storybook/nextjs-vite/navigation.mock'
import { expect, fn, waitFor } from 'storybook/test'

import { mockApiClient } from '../../../../.storybook/mock-api-client'
import { ApiError } from '../../../api-client/api.errors'
import { EvalScenario, type EvalRun } from '../../../../contract/api/eval-api'
import { evalRunFixture } from '../../../../contract/api/__tests__/eval-run-fixture'
import { RunMockEvalsButton } from './run-mock-evals-button'

import type { ApiClient } from '../../../api-client/api-client/api-client'

/** The status the API answers when the eval run is refused. */
const SERVICE_UNAVAILABLE = 503

/** Records the runs started; the story that uses it sets its answer in `beforeEach`. */
const runEvals = fn<ApiClient['runEvals']>()

/** Answers the run `RunsThenFinishes` holds, so its play function sees the running state first. */
let finishRun = (): void => undefined

const meta = {
  component: RunMockEvalsButton,
} satisfies Meta<typeof RunMockEvalsButton>

export default meta

type Story = StoryObj<typeof meta>

export const Idle: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Run scripted evals' })).not.toHaveAttribute('aria-disabled')
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
    await expect(canvas.getByRole('alert')).toBeEmptyDOMElement()
  },
}

/** The button is busy while the run lasts, then the page refreshes to show the new scores. */
export const RunsThenFinishes: Story = {
  parameters: mockApiClient({ runEvals }),
  beforeEach: () => {
    runEvals.mockReset()
    runEvals.mockImplementation(
      () =>
        new Promise<EvalRun>((resolve) => {
          finishRun = () => resolve(evalRunFixture())
        }),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Run scripted evals' }))

    await expect(await canvas.findByRole('button', { name: 'Running…' })).toHaveAttribute('aria-disabled', 'true')
    await expect(canvas.getByRole('status')).toHaveTextContent('Running the scripted evals.')
    await expect(runEvals).toHaveBeenCalledWith({ scenario: EvalScenario.MockCompetent })

    finishRun()

    await expect(await canvas.findByRole('button', { name: 'Run scripted evals' })).not.toHaveAttribute('aria-disabled')
    await expect(canvas.getByRole('status')).toHaveTextContent('Scripted evals finished.')
    await waitFor(() => expect(getRouter().refresh).toHaveBeenCalled())
    await expect(canvas.getByRole('alert')).toBeEmptyDOMElement()
  },
}

/** The API refused the run: the message shows under the button, which can be pressed again. */
export const Failed: Story = {
  parameters: mockApiClient({
    runEvals: () => Promise.reject(new ApiError(SERVICE_UNAVAILABLE, 'unavailable', 'Evals are unavailable.')),
  }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Run scripted evals' }))

    await waitFor(() => expect(canvas.getByRole('alert')).toHaveTextContent('Evals are unavailable.'))
    await expect(canvas.getByRole('button', { name: 'Run scripted evals' })).not.toHaveAttribute('aria-disabled')
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
  },
}

export const FailedDarkScheme: Story = { ...Failed, globals: { colorScheme: 'dark' } }
