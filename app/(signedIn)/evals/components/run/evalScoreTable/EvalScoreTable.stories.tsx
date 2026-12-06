import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { EvalFixtureSet, EvalScenario } from '../../../../../../contract/api/evalApi'
import { evalRunFixture, evalScoresFixture } from '../../../../../../contract/api/__tests__/evalRunFixture'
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

/** A real model with a price shows what the run cost, every digit of the millionths of a dollar. */
export const RealModel: Story = {
  args: {
    run: evalRunFixture({
      scenario: EvalScenario.Real,
      model: 'claude-model-test',
      rulesAndAgent: evalScoresFixture({ tokensPerCase: 4_200, latencyMsPerCase: 2_100, costMicroUsd: 18_450n }),
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('columnheader', { name: 'Rules + agent' })).toBeVisible()
    await expect(canvas.getByRole('row', { name: 'Cost of the run - $0.018450' })).toBeVisible()
  },
}

/** A scripted model has no price: its cost is unknown, not zero. */
export const CostUnknown: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('row', { name: 'Cost of the run - unknown' })).toBeVisible()
  },
}

/** The hard set is not gated, so it has no gate row. */
export const HardSet: Story = {
  args: { run: evalRunFixture({ fixtureSet: EvalFixtureSet.Hard }) },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('rowheader', { name: 'Hard gates' })).toBeNull()
    await expect(canvas.queryByText('Gates pass')).toBeNull()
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
