import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { CaseRoute, CaseStatus } from '../../../../contract/cases/caseEnums'
import { CaseFilters } from './CaseFilters'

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
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox', { name: 'Status' })).toHaveValue(CaseStatus.NeedsReview)
    await expect(canvas.getByRole('combobox', { name: 'Rail' })).toHaveValue('')
    await expect(canvas.getByRole('combobox', { name: 'Route' })).toHaveValue(CaseRoute.Rules)
  },
}
