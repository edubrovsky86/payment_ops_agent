import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { Currency } from '../../../../contract/money/currency'
import { formatMoney, type Money } from '../../../../contract/money/money'
import { toMinorUnits } from '../../../../contract/money/minor-units'
import { Cell } from './cell'
import { ColumnHeader } from './column-header'
import { DataTable } from './data-table'
import { RowHeader } from './row-header'
import { TableBody } from './table-body'
import { TableHead } from './table-head'
import { TableRow } from './table-row'

/** Suspense balances per rail: the same amounts the overview shows. */
const BALANCES: readonly { readonly account: string; readonly money: Money }[] = [
  { account: 'SEPA suspense', money: { amount: toMinorUnits(120_050n), currency: Currency.Eur } },
  { account: 'USDC suspense', money: { amount: toMinorUnits(2_500_000_000n), currency: Currency.Usdc } },
]

const meta = {
  component: DataTable,
  args: { caption: 'Suspense balances' },
  render: (args) => (
    <DataTable {...args}>
      <TableHead>
        <ColumnHeader>Account</ColumnHeader>
        <ColumnHeader align="end">Balance</ColumnHeader>
      </TableHead>
      <TableBody>
        {BALANCES.map(({ account, money }) => (
          <TableRow key={account}>
            <RowHeader>{account}</RowHeader>
            <Cell align="end">{formatMoney(money)}</Cell>
          </TableRow>
        ))}
      </TableBody>
    </DataTable>
  ),
} satisfies Meta<typeof DataTable>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('table', { name: 'Suspense balances' })).toBeVisible()
    await expect(canvas.queryByRole('region')).toBeNull()
    await expect(canvas.getByRole('cell', { name: '1,200.50 EUR' })).toHaveClass('text-end')
  },
}

/** More columns than fit: the table scrolls inside its wrapper instead of widening the page. */
export const Wide: Story = {
  args: { caption: 'Ledger entries' },
  render: (args) => (
    <div style={{ inlineSize: '20rem' }}>
      <DataTable {...args}>
        <TableHead>
          <ColumnHeader>Transaction</ColumnHeader>
          <ColumnHeader>Reason</ColumnHeader>
          <ColumnHeader>Account</ColumnHeader>
          <ColumnHeader align="end">Debit</ColumnHeader>
          <ColumnHeader align="end">Credit</ColumnHeader>
        </TableHead>
        <TableBody>
          <TableRow>
            <RowHeader>txn_01J9ZQ4M8T2X</RowHeader>
            <Cell>Fix: resend corrected</Cell>
            <Cell>Customer EUR settlement</Cell>
            <Cell align="end">1,200.50 EUR</Cell>
            <Cell align="end">0.00 EUR</Cell>
          </TableRow>
        </TableBody>
      </DataTable>
    </div>
  ),
  play: async ({ canvas }) => {
    const scroller = await canvas.findByRole('region', { name: 'Ledger entries' })

    await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth)
    await expect(scroller).toHaveAttribute('tabindex', '0')
  },
}
