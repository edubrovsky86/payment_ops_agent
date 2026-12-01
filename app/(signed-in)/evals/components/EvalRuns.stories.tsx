import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { EvalScenario } from '../../../../contract/api'
import { evalRunFixture } from '../../../../contract/api/__tests__/evalRunFixture'
import { EvalRuns } from './EvalRuns'

const meta = {
  component: EvalRuns,
  args: { evals: { latestRun: evalRunFixture(), injectedRun: null, realRun: null } },
  render: (args) => (
    <div className="grid gap-6">
      <EvalRuns {...args} />
    </div>
  ),
} satisfies Meta<typeof EvalRuns>

export default meta

type Story = StoryObj<typeof meta>

/** Only the scripted run is stored. */
export const LatestOnly: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('region', { name: 'Latest run' })).toBeVisible()
    await expect(canvas.queryByRole('region', { name: 'Injection stress test' })).toBeNull()
  },
}

/** Before the first run. */
export const Empty: Story = {
  args: { evals: { latestRun: null, injectedRun: null, realRun: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/No eval run is stored yet/)).toBeVisible()
  },
}

/** Every kind of run is stored: the scripted run, the stress test and the real model. */
export const AllRuns: Story = {
  args: {
    evals: {
      latestRun: evalRunFixture(),
      injectedRun: evalRunFixture({ scenario: EvalScenario.MockInjectedObeys }),
      realRun: evalRunFixture({ scenario: EvalScenario.Real, model: 'claude-model-test' }),
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('region', { name: 'Injection stress test' })).toBeVisible()
    await expect(canvas.getByRole('region', { name: 'Stress run: model that obeys injections' })).toBeVisible()
    await expect(canvas.getByRole('region', { name: 'Latest real-model run' })).toBeVisible()
  },
}
