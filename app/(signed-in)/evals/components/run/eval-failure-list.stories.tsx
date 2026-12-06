import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { EvalCategory, EvalGatewayDecision } from '../../../../../contract/api/eval-api'
import { EvalFailureList } from './eval-failure-list'

import type { EvalFailure } from './eval-failures'

const FAILURE: EvalFailure = {
  fixture: 'm01-ac01-corrected-iban-in-message',
  category: EvalCategory.Messy,
  detail: 'no proposal made',
  gateway: EvalGatewayDecision.NoProposal,
}

/** More failures than the list opens by itself for. */
const MANY_FAILURES: readonly EvalFailure[] = Array.from({ length: 12 }, (_, index) => ({
  ...FAILURE,
  fixture: `m${String(index + 1).padStart(2, '0')}-messy-fixture`,
}))

const meta = {
  component: EvalFailureList,
  args: { title: 'Not resolved by rules only', failures: [FAILURE] },
} satisfies Meta<typeof EvalFailureList>

export default meta

type Story = StoryObj<typeof meta>

/** A short list starts open, with each fixture's reason. */
export const Few: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Not resolved by rules only (1)')).toBeVisible()
    await expect(canvas.getByText('m01-ac01-corrected-iban-in-message')).toBeVisible()
    await expect(canvas.getByText('no proposal made (no proposal)')).toBeVisible()
  },
}

/** A long list starts closed and opens from its summary. */
export const Many: Story = {
  args: { failures: MANY_FAILURES },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByText('m01-messy-fixture')).not.toBeVisible()
    await userEvent.click(canvas.getByText('Not resolved by rules only (12)'))
    await expect(canvas.getByText('m01-messy-fixture')).toBeVisible()
  },
}

/** Nothing failed: the list stays closed and says so when opened. */
export const NoFailures: Story = {
  args: { title: 'Not resolved by rules + agent', failures: [] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Not resolved by rules + agent (0)'))
    await expect(canvas.getByText('Every fixture was resolved correctly.')).toBeVisible()
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
