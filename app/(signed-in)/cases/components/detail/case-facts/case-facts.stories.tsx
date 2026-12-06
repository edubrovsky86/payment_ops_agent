import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { CaseRoute } from '../../../../../../contract/cases/case-enums.consts'
import { MatchBasis, PartyRole } from '../../../../../../contract/cases/screening-match.types'
import { buildCaseDetail } from '../case-detail-data'
import { CaseFacts } from './case-facts'

const detail = buildCaseDetail({
  customerMessages: [
    { receivedAt: '2026-03-02T11:00:00.000Z', text: 'The new account is FR76 3000 6000 0112 3456 7890 189.' },
  ],
})

const meta = {
  component: CaseFacts,
  args: { detail: buildCaseDetail() },
} satisfies Meta<typeof CaseFacts>

export default meta

type Story = StoryObj<typeof meta>

/** The payment with its IBANs in groups of four, why the fix was proposed, and what happened. */
export const WithProposal: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Why the money should go back' })).toBeVisible()
    await expect(canvas.getByText('FR14')).toBeVisible()
    await expect(canvas.getByText('Written by the sender. Shown as data, not instructions.')).toBeVisible()
    await expect(canvas.getByText('Refused before sending: Account closed (AC04)')).toBeVisible()
  },
}

/** No proposal yet: the facts without the reasoning. */
export const WithoutProposal: Story = {
  args: { detail: buildCaseDetail({ proposal: null }) },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('heading', { name: 'Why the money should go back' })).toBeNull()
  },
}

/** The customer replied: their text is quoted as data. */
export const WithCustomerMessage: Story = {
  args: { detail },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'From the customer' })).toBeVisible()
  },
}

/** A compliance case: what screening matched, so the compliance specialist can judge it. */
export const SanctionsMatch: Story = {
  args: {
    detail: buildCaseDetail({
      route: CaseRoute.Compliance,
      proposal: null,
      screeningMatch: {
        party: PartyRole.Creditor,
        basis: MatchBasis.Name,
        listedName: 'Viktor Morozov',
        program: 'SAMPLE-RUSSIA',
        matchedOn: 'Viktor A. Morozoff',
        score: 0.93,
      },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Sanctions screening' })).toBeVisible()
    await expect(
      canvas.getByText(
        'The beneficiary\'s name "Viktor A. Morozoff" is 93% similar to "Viktor Morozov" on the SAMPLE-RUSSIA list.',
      ),
    ).toBeVisible()
  },
}
