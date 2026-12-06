import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import type { TransactionView } from '../../../../../contract/api/ledgerApi.types'
import { accountIdSchema, caseIdSchema, transactionIdSchema } from '../../../../../contract/ids/entityIds.types'
import { LedgerReason } from '../../../../../contract/ledger/ledgerEnums.consts'
import { Currency } from '../../../../../contract/money/currency'
import { toMinorUnits } from '../../../../../contract/money/minorUnits'
import { TransactionList } from './TransactionList'

const HOLD_ID = transactionIdSchema.parse('txn_hold_1')

const HOLD: TransactionView = {
  id: HOLD_ID,
  reason: LedgerReason.PaymentHold,
  reversesId: null,
  caseId: null,
  createdAt: '2026-01-01T09:00:00.000Z',
  entries: [
    {
      accountId: accountIdSchema.parse('customer_ana_eur'),
      accountName: 'customer_ana_eur',
      amount: toMinorUnits(-120_050n),
      currency: Currency.Eur,
    },
    {
      accountId: accountIdSchema.parse('suspense_sepa'),
      accountName: 'suspense_sepa',
      amount: toMinorUnits(120_050n),
      currency: Currency.Eur,
    },
  ],
}

/** The fix of a case reverses the hold. */
const RETURN: TransactionView = {
  id: transactionIdSchema.parse('txn_return_1'),
  reason: LedgerReason.FixReturnToSender,
  reversesId: HOLD_ID,
  caseId: caseIdSchema.parse('case_1'),
  createdAt: '2026-01-01T10:00:00.000Z',
  entries: [
    {
      accountId: accountIdSchema.parse('suspense_sepa'),
      accountName: 'suspense_sepa',
      amount: toMinorUnits(-120_050n),
      currency: Currency.Eur,
    },
    {
      accountId: accountIdSchema.parse('customer_ana_eur'),
      accountName: 'customer_ana_eur',
      amount: toMinorUnits(120_050n),
      currency: Currency.Eur,
    },
  ],
}

const meta = {
  component: TransactionList,
  args: { transactions: [RETURN, HOLD] },
} satisfies Meta<typeof TransactionList>

export default meta

type Story = StoryObj<typeof meta>

/** Newest first. A fix links to its case and names the transaction it reverses. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const [newest] = canvas.getAllByRole('listitem')

    await expect(canvas.getByRole('list', { name: 'Transactions' })).toBeVisible()
    await expect(newest).toHaveTextContent('reverses txn_hold_1')
    await expect(canvas.getByRole('link', { name: 'Case' })).toHaveAttribute('href', '/cases/case_1')
    await expect(canvas.getAllByText('-1,200.50 EUR')).toHaveLength(2)
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }

/** A control under each transaction's entries, as the ledger page's reversal request. */
export const WithAction: Story = {
  args: { renderAction: (transaction) => <p>Action for {transaction.id}</p> },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Action for txn_hold_1')).toBeVisible()
  },
}

/** On a case page: the case's customer account shows by its holder's name, the bank's accounts in words. */
export const OnACase: Story = {
  args: { customer: { accountId: accountIdSchema.parse('customer_ana_eur'), holderName: 'Ana Silva' } },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText('Ana Silva').length).toBeGreaterThan(0)
    await expect(canvas.getAllByText('SEPA suspense').length).toBeGreaterThan(0)
    await expect(canvas.queryByText('customer_ana_eur')).toBeNull()
  },
}
