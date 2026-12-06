import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { Pager } from './pager'

const meta = {
  component: Pager,
  args: { first: 51, last: 100, total: 107, previousHref: '/cases?page=1', nextHref: '/cases?page=3' },
} satisfies Meta<typeof Pager>

export default meta

type Story = StoryObj<typeof meta>

/** A middle page: where it sits, and links both ways. */
export const MiddlePage: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Showing 51–100 of 107')).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Next page' })).toBeVisible()
  },
}

/** The only page: no links. */
export const OnlyPage: Story = {
  args: { first: 1, last: 7, total: 7, previousHref: null, nextHref: null },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('link')).toBeNull()
  },
}
