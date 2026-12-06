import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import type { AuditRow } from '../../../../../contract/api/auditApi.types'
import { AuditDecision, FixAction } from '../../../../../contract/cases/caseEnums.consts'
import { caseIdSchema } from '../../../../../contract/ids/entityIds.types'
import { AuditTable } from './AuditTable'

const ROWS: readonly AuditRow[] = [
  {
    id: 'audit_2',
    at: '2026-01-01T10:05:00.000Z',
    caseId: caseIdSchema.parse('case_1'),
    paymentReference: 'PAY-582BCC0D',
    actor: 'Rhea',
    reference: 'CASE-0001',
    event: 'gateway_check',
    action: FixAction.ResendCorrected,
    decision: AuditDecision.Blocked,
    reason: 'the corrected IBAN fails its checksum',
  },
  {
    id: 'audit_1',
    at: '2026-01-01T10:00:00.000Z',
    caseId: null,
    paymentReference: null,
    actor: 'system',
    reference: null,
    event: 'demo_batch_loaded',
    action: null,
    decision: AuditDecision.Allowed,
    reason: 'demo batch of 12 payments',
  },
]

const meta = {
  component: AuditTable,
  args: { rows: ROWS },
} satisfies Meta<typeof AuditTable>

export default meta

type Story = StoryObj<typeof meta>

/** A row about a case links to it; an event without a case or a fix shows dashes. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('table', { name: 'Audit log' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'PAY-582BCC0D' })).toHaveAttribute('href', '/cases/case_1')
    await expect(canvas.getByRole('cell', { name: 'Rhea' })).toBeVisible()
    await expect(canvas.getByRole('cell', { name: 'Gateway check' })).toBeVisible()
    await expect(canvas.getAllByRole('cell', { name: '-' })).toHaveLength(2)
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
