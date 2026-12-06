import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minor-units'
import { RailName } from '../../../../contract/rails/rail-types'
import { SuspenseBalanceCard } from './suspense-balance-card'

const meta = {
  component: SuspenseBalanceCard,
  args: { entry: { rail: RailName.Sepa, currency: Currency.Eur, balance: toMinorUnits(29_031_600n) } },
} satisfies Meta<typeof SuspenseBalanceCard>

export default meta

type Story = StoryObj<typeof meta>

export const Sepa: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('SEPA suspense (EUR)')).toBeVisible()
    await expect(canvas.getByText('290,316.00 EUR')).toBeVisible()
  },
}

/** USDC has six decimal places, all shown. */
export const Usdc: Story = {
  args: { entry: { rail: RailName.Stablecoin, currency: Currency.Usdc, balance: toMinorUnits(22_200_000_000n) } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('22,200.000000 USDC')).toBeVisible()
  },
}

export const Empty: Story = {
  args: { entry: { rail: RailName.Sepa, currency: Currency.Eur, balance: toMinorUnits(0n) } },
}
