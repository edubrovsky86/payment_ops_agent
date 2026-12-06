import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { AuditDecision, FixAction } from '../../../../contract/cases/case-enums.consts'
import { AuditFilters } from './audit-filters'

const meta = {
  component: AuditFilters,
  args: { current: {} },
} satisfies Meta<typeof AuditFilters>

export default meta

type Story = StoryObj<typeof meta>

/** No filter set: both selects show "All", and a choice can be made before applying. */
export const NoFilter: Story = {
  play: async ({ canvas, userEvent }) => {
    const form = canvas.getByRole('form', { name: 'Filter audit log' })
    const decision = canvas.getByRole('combobox', { name: 'Decision' })

    await expect(form).toHaveAttribute('method', 'get')
    await expect(decision).toHaveValue('')
    await expect(canvas.getByRole('combobox', { name: 'Action' })).toHaveValue('')

    await userEvent.selectOptions(decision, AuditDecision.Blocked)
    await expect(form).toHaveFormValues({ decision: AuditDecision.Blocked, action: '' })
  },
}

/** The page's current filters are preselected, and Clear goes back to the unfiltered log. */
export const Filtered: Story = {
  args: { current: { decision: AuditDecision.Allowed, action: FixAction.ReturnToSender } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('combobox', { name: 'Decision' })).toHaveValue(AuditDecision.Allowed)
    await expect(canvas.getByRole('combobox', { name: 'Action' })).toHaveValue(FixAction.ReturnToSender)
    await expect(canvas.getByRole('link', { name: 'Clear' })).toHaveAttribute('href', '/audit')
  },
}
