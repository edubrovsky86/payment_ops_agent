import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { EvalScenario } from '../../../../contract/api'
import { evalRunFixture } from '../../../../contract/api/__tests__/evalRunFixture'
import { EvalRunSummary } from './EvalRunSummary'

const meta = {
  component: EvalRunSummary,
  args: { run: evalRunFixture() },
} satisfies Meta<typeof EvalRunSummary>

export default meta

type Story = StoryObj<typeof meta>

/** A scripted run says it proves the wiring, not the model. */
export const Scripted: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Scripted model, careful')).toBeVisible()
    await expect(canvas.getByText(/says nothing about how well a real model does/)).toBeVisible()
  },
}

/** A real-model run names the model. */
export const RealModel: Story = {
  args: { run: evalRunFixture({ scenario: EvalScenario.Real, model: 'claude-model-test' }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/claude-model-test, last run 2026-01-01 10:00 UTC/)).toBeVisible()
  },
}
