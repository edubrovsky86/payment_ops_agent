import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { getRouter } from '@storybook/nextjs-vite/navigation.mock'
import { expect, fn, waitFor } from 'storybook/test'

import { mockApiClient } from '../../../../.storybook/mockApiClient'
import { ApiError } from '../../../api-client/ApiError'
import { EvalScenario, type EvalRun } from '../../../../contract/api'
import { evalRunFixture } from '../../../../contract/api/__tests__/evalRunFixture'
import { RunMockEvalsButton } from './RunMockEvalsButton'

/** The status the API answers when the eval run is refused. */
const SERVICE_UNAVAILABLE = 503

/** A run the story finishes when it is ready to, so the running state can be checked first. */
function heldRun(): { readonly runEvals: () => Promise<EvalRun>; readonly finish: () => void } {
  let finish = (): void => undefined

  return {
    runEvals: fn(
      () =>
        new Promise<EvalRun>((resolve) => {
          finish = () => resolve(evalRunFixture())
        }),
    ),
    finish: () => finish(),
  }
}

const meta = {
  component: RunMockEvalsButton,
} satisfies Meta<typeof RunMockEvalsButton>

export default meta

type Story = StoryObj<typeof meta>

export const Idle: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Run scripted evals' })).toBeEnabled()
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
    await expect(canvas.getByRole('alert')).toBeEmptyDOMElement()
  },
}

const held = heldRun()

/** The button is busy while the run lasts, then the page refreshes to show the new scores. */
export const RunsThenFinishes: Story = {
  parameters: mockApiClient({ runEvals: held.runEvals }),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Run scripted evals' }))

    await expect(await canvas.findByRole('button', { name: 'Running…' })).toBeDisabled()
    await expect(canvas.getByRole('status')).toHaveTextContent('Running the scripted evals.')
    await expect(held.runEvals).toHaveBeenCalledWith({ scenario: EvalScenario.MockCompetent })

    held.finish()

    await expect(await canvas.findByRole('button', { name: 'Run scripted evals' })).toBeEnabled()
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
    await expect(canvas.getByRole('button', { name: 'Run scripted evals' })).toBeEnabled()
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
  },
}

export const FailedDarkScheme: Story = { ...Failed, globals: { colorScheme: 'dark' } }
