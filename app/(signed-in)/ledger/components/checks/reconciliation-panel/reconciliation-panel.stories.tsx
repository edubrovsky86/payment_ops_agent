import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { SectionResultType } from '../../../../../api-client/settle-call'
import { RECONCILIATION_CLEAN, RECONCILIATION_WITH_DIFFERENCE } from '../ledger-checks-data'
import { ReconciliationPanel } from './reconciliation-panel'

const meta = {
  component: ReconciliationPanel,
  args: { result: { type: SectionResultType.Loaded, value: RECONCILIATION_CLEAN } },
} satisfies Meta<typeof ReconciliationPanel>

export default meta

type Story = StoryObj<typeof meta>

/** Every account matches its payments. */
export const Reconciled: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/All \d+ checks reconcile/)).toBeVisible()
    // Everything reconciles, so the checks start folded.
    await expect(canvas.getByRole('table', { hidden: true })).not.toBeVisible()
    await expect(canvas.getAllByText('Reconciled')).toHaveLength(6)
    await expect(canvas.queryByText('Difference', { selector: 'span' })).toBeNull()
  },
}

/** SEPA holds is short of its in-flight payments: the line shows both sides and the difference. */
export const WithDifference: Story = {
  args: { result: { type: SectionResultType.Loaded, value: RECONCILIATION_WITH_DIFFERENCE } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('1 check shows a difference as of 2026-03-10 12:00 UTC.')).toBeVisible()
    // A difference opens the checks.
    await expect(canvas.getByRole('table')).toBeVisible()

    const row = canvas.getByRole('row', { name: /Holds vs in-flight payments SEPA/ })

    await expect(row).toHaveTextContent('120.00 EUR')
    await expect(row).toHaveTextContent('170.00 EUR3 payments')
    await expect(row).toHaveTextContent('-50.00 EUR')
    await expect(row).toHaveTextContent('Difference')
  },
}

export const Empty: Story = {
  args: { result: { type: SectionResultType.Loaded, value: { asOf: RECONCILIATION_CLEAN.asOf, rails: [] } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No rails to reconcile.')).toBeVisible()
  },
}

export const Error: Story = {
  args: { result: { type: SectionResultType.Failed, message: 'The ledger could not be read.' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('The ledger could not be read.')
  },
}

export const DarkScheme: Story = {
  args: { result: { type: SectionResultType.Loaded, value: RECONCILIATION_WITH_DIFFERENCE } },
  globals: { colorScheme: 'dark' },
}
