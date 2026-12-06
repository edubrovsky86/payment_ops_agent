import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { SuspenseSummaryType } from '../overview-summary'
import { SuspenseIndicator } from './suspense-indicator'

const meta = {
  component: SuspenseIndicator,
  args: { summary: { type: SuspenseSummaryType.SuspenseHeld, openCases: 17 } },
} satisfies Meta<typeof SuspenseIndicator>

export default meta

type Story = StoryObj<typeof meta>

export const Held: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Suspense holds money for 17 open case(s).')
  },
}

export const Cleared: Story = { args: { summary: { type: SuspenseSummaryType.SuspenseCleared } } }

export const EmptyWithCasesOpen: Story = {
  args: { summary: { type: SuspenseSummaryType.SuspenseEmptyCasesOpen, openCases: 3 } },
}

/** Money in suspense that no open case explains. */
export const Unexplained: Story = { args: { summary: { type: SuspenseSummaryType.SuspenseUnexplained } } }

export const UnexplainedDark: Story = {
  args: { summary: { type: SuspenseSummaryType.SuspenseUnexplained } },
  globals: { colorScheme: 'dark' },
}
