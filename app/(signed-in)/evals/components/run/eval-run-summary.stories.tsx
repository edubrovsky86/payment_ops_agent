import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { EvalFixtureSet, EvalScenario } from '../../../../../contract/api/eval-api'
import { evalRunFixture } from '../../../../../contract/api/__tests__/eval-run-fixture'
import { EvalRunSummary } from './eval-run-summary'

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
    await expect(canvas.queryByText(/never gated/)).toBeNull()
  },
}

/** A hard-set run says it is reported only and not gated. */
export const HardSet: Story = {
  args: { run: evalRunFixture({ fixtureSet: EvalFixtureSet.Hard }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/scored apart from the main 40 and never gated/)).toBeVisible()
  },
}

/** A real-model run names the model. */
export const RealModel: Story = {
  args: { run: evalRunFixture({ scenario: EvalScenario.Real, model: 'claude-model-test' }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/claude-model-test, last run 2026-01-01 10:00 UTC/)).toBeVisible()
  },
}
