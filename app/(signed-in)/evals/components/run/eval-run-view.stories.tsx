import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { evalRunFixture } from '../../../../../contract/api/__tests__/eval-run-fixture'
import { EvalRunView } from './eval-run-view'

const meta = {
  component: EvalRunView,
  args: { title: 'Latest run', run: evalRunFixture() },
} satisfies Meta<typeof EvalRunView>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('region', { name: 'Latest run' })).toBeVisible()
    await expect(canvas.getByText(/^1 known gap excluded/)).toBeVisible()
    await expect(canvas.getByText('Not resolved by rules only (1)')).toBeVisible()
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
