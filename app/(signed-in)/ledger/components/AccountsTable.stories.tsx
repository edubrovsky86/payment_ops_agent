import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import type { AccountView } from '../../../../contract/api'
import { accountIdSchema } from '../../../../contract/ids/entityIds'
import { AccountKind } from '../../../../contract/ledger/ledgerEnums'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minorUnits'
import { AccountsTable } from './AccountsTable'

const ACCOUNTS: readonly AccountView[] = [
  {
    id: accountIdSchema.parse('acc_customer_eur'),
    name: 'customer_ana_eur',
    kind: AccountKind.Customer,
    currency: Currency.Eur,
    balance: toMinorUnits(120_050n),
  },
  {
    id: accountIdSchema.parse('acc_customer_usdc'),
    name: 'customer_ana_usdc',
    kind: AccountKind.Customer,
    currency: Currency.Usdc,
    balance: toMinorUnits(2_500_000_001n),
  },
  {
    id: accountIdSchema.parse('acc_funding_sepa'),
    name: 'funding_sepa',
    kind: AccountKind.System,
    currency: Currency.Eur,
    balance: toMinorUnits(-120_050n),
  },
]

const meta = {
  component: AccountsTable,
  args: { accounts: ACCOUNTS },
} satisfies Meta<typeof AccountsTable>

export default meta

type Story = StoryObj<typeof meta>

/** Balances in each currency's own scale; a funding account is named as such and negative. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('table', { name: 'Accounts' })).toBeVisible()
    await expect(canvas.getByRole('cell', { name: '2,500.000001 USDC' })).toBeVisible()
    await expect(canvas.getByRole('rowheader', { name: 'Demo funding (opening balances): funding_sepa' })).toBeVisible()
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
