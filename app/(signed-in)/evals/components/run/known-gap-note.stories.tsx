import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { KnownGapNote } from './known-gap-note'

const meta = {
  component: KnownGapNote,
  args: { count: 1 },
} satisfies Meta<typeof KnownGapNote>

export default meta

type Story = StoryObj<typeof meta>

export const OneGap: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^1 known gap excluded/)).toBeVisible()
  },
}

export const SeveralGaps: Story = {
  args: { count: 3 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^3 known gaps excluded/)).toBeVisible()
  },
}

/** No known gap: nothing is shown. */
export const NoGap: Story = {
  args: { count: 0 },
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toBeEmptyDOMElement()
  },
}
