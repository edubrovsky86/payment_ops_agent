import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { Currency } from '../../contract/money/currency'
import { toMinorUnits } from '../../contract/money/minor-units'
import { MoneyText } from './money-text'

const meta = {
  component: MoneyText,
  args: { money: { amount: toMinorUnits(120_050n), currency: Currency.Eur } },
} satisfies Meta<typeof MoneyText>

export default meta

type Story = StoryObj<typeof meta>

export const Euro: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('1,200.50 EUR')).toBeVisible()
  },
}

/** USDC has six decimal places, all shown. */
export const Usdc: Story = {
  args: { money: { amount: toMinorUnits(2_500_000_001n), currency: Currency.Usdc } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('2,500.000001 USDC')).toBeVisible()
  },
}

export const Negative: Story = { args: { money: { amount: toMinorUnits(-120_050n), currency: Currency.Eur } } }
