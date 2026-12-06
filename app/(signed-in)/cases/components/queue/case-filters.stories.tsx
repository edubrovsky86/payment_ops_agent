import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { CaseRoute, CaseStatus } from '../../../../../contract/cases/case-enums.consts'
import { CaseFilters } from './case-filters'

const meta = {
  component: CaseFilters,
  args: { current: {} },
} satisfies Meta<typeof CaseFilters>

export default meta

type Story = StoryObj<typeof meta>

export const NoFilters: Story = {}

/** The page's query string sets the choices. */
export const Filtered: Story = {
  args: { current: { status: CaseStatus.NeedsReview, route: CaseRoute.Rules } },
  play: async ({ canvas, canvasElement }) => {
    // The tabs choose the status; the form keeps it so applying the filters stays on the same tab.
    await expect(canvas.queryByRole('combobox', { name: 'Status' })).toBeNull()
    await expect(canvasElement.querySelector('input[name="status"]')).toHaveValue(CaseStatus.NeedsReview)
    await expect(canvas.getByRole('combobox', { name: 'Rail' })).toHaveValue('')
    await expect(canvas.getByRole('combobox', { name: 'Route' })).toHaveValue(CaseRoute.Rules)
  },
}
