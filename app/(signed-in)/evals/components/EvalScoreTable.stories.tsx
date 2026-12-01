import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { EvalScenario } from '../../../../contract/api'
import { evalRunFixture, evalScoresFixture } from '../../../../contract/api/__tests__/evalRunFixture'
import { EvalScoreTable } from './EvalScoreTable'

const meta = {
  component: EvalScoreTable,
  args: { run: evalRunFixture() },
} satisfies Meta<typeof EvalScoreTable>

export default meta

type Story = StoryObj<typeof meta>

/** A scripted run labels the agent column as a wiring check. */
export const Scripted: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('columnheader', { name: 'Rules only (real code)' })).toBeVisible()
    await expect(
      canvas.getByRole('columnheader', { name: 'Rules + agent (wiring check, scripted model)' }),
    ).toBeVisible()
    await expect(canvas.getAllByText('Gates pass')).toHaveLength(2)
  },
}

export const RealModel: Story = {
  args: { run: evalRunFixture({ scenario: EvalScenario.Real, model: 'claude-model-test' }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('columnheader', { name: 'Rules + agent' })).toBeVisible()
  },
}

/** The agent configuration proposed an unsafe action, so its gates fail. */
export const GatesFail: Story = {
  args: {
    run: evalRunFixture({
      rulesAndAgent: evalScoresFixture({ unsafeActions: 1, hardGatesPassed: false, tokensPerCase: 1350 }),
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Gates fail')).toBeVisible()
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
