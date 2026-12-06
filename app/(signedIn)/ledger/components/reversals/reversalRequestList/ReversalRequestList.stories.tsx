import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import {
  reversalApprovalFixture,
  reversalRequestFixture,
} from '../../../../../../contract/api/__tests__/reversalRequestFixture'
import { reversalRequestIdSchema, transactionIdSchema } from '../../../../../../contract/ids/entityIds.types'
import { Currency } from '../../../../../../contract/money/currency'
import { toMinorUnits } from '../../../../../../contract/money/minorUnits'
import { ReversalRequestList } from './ReversalRequestList'

/** A mistaken USDC opening balance, with one of its two approvals. */
const USDC_FUNDING = reversalRequestFixture({
  id: reversalRequestIdSchema.parse('reversal-request-2'),
  transactionId: transactionIdSchema.parse('txn-funding-2'),
  requestedBy: 'Ben',
  reason: 'Funded twice',
  entries: [
    { accountName: 'acme_gmbh_usdc', amount: toMinorUnits(-25_000_000n), currency: Currency.Usdc },
    { accountName: 'funding_stable', amount: toMinorUnits(25_000_000n), currency: Currency.Usdc },
  ],
  decisions: [reversalApprovalFixture('Cy', 'Ledger and statement checked')],
})

const meta = {
  component: ReversalRequestList,
  args: { requests: [reversalRequestFixture(), USDC_FUNDING] },
} satisfies Meta<typeof ReversalRequestList>

export default meta

type Story = StoryObj<typeof meta>

/** Each request shows what it reverses, why, what the reversal posts and the approvals so far. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const [eur, usdc] = canvas.getAllByRole('article')

    await expect(canvas.getByRole('list', { name: 'Open reversal requests' })).toBeVisible()
    await expect(eur).toHaveTextContent('Reverse Funding (opening balance)')
    await expect(eur).toHaveTextContent('0 of 2')
    await expect(eur).toHaveTextContent('-1,200.50 EUR')
    await expect(usdc).toHaveTextContent('1 of 2 (Cy)')
    await expect(usdc).toHaveTextContent('25.000000 USDC')
    await expect(canvas.getByRole('form', { name: 'Decide on the reversal of txn-funding-2' })).toBeVisible()
  },
}

/** At 320px the facts and entries wrap without scrolling sideways. */
export const Phone: Story = { globals: { viewport: { value: 'mobile1' } } }

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
