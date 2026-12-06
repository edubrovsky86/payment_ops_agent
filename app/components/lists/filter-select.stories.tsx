import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { CaseStatus } from '../../../contract/cases/case-enums.consts'
import { CASE_STATUS_LABEL } from '../labels/case-labels'
import { FilterSelect } from './filter-select'

const STATUS_OPTIONS = Object.values(CaseStatus).map((status) => ({ value: status, label: CASE_STATUS_LABEL[status] }))

const meta = {
  component: FilterSelect,
  args: { name: 'status', label: 'Status', options: STATUS_OPTIONS, selected: undefined },
} satisfies Meta<typeof FilterSelect>

export default meta

type Story = StoryObj<typeof meta>

/** No filter: the "All" choice. */
export const All: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox', { name: 'Status' })).toHaveValue('')
  },
}

export const Selected: Story = {
  args: { selected: CaseStatus.NeedsReview },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox', { name: 'Status' })).toHaveValue(CaseStatus.NeedsReview)
  },
}
