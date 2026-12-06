import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { SectionResultType } from '../../../../../api-client/settleCall'
import { SUSPENSE_AGING_EMPTY, SUSPENSE_AGING_OPEN } from '../ledgerChecksData'
import { SuspenseAgingPanel } from './SuspenseAgingPanel'

const meta = {
  component: SuspenseAgingPanel,
  args: { result: { type: SectionResultType.Loaded, value: SUSPENSE_AGING_OPEN } },
} satisfies Meta<typeof SuspenseAgingPanel>

export default meta

type Story = StoryObj<typeof meta>

/** Each rail in its own currency, with counts and amounts per age bucket and a total. */
export const Loaded: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('table', { name: 'Suspense by age' })).toBeVisible()
    await expect(canvas.getByRole('columnheader', { name: 'Over 7 days' })).toBeVisible()
    await expect(canvas.getByRole('cell', { name: '3,100.00 EUR 1 payment' })).toBeVisible()
    await expect(canvas.getByRole('cell', { name: '3,670.50 EUR 4 payments' })).toBeVisible()
    await expect(canvas.getByRole('rowheader', { name: 'USDC (USDC)' })).toBeVisible()
  },
}

export const Empty: Story = {
  args: { result: { type: SectionResultType.Loaded, value: SUSPENSE_AGING_EMPTY } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Nothing in suspense/)).toBeVisible()
    await expect(canvas.queryByRole('table')).toBeNull()
  },
}

export const Error: Story = {
  args: { result: { type: SectionResultType.Failed, message: 'The ledger could not be read.' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('The ledger could not be read.')
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
