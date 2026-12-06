import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { CaseRoute, CaseStatus } from '../../../../../../contract/cases/caseEnums.consts'
import { caseIdSchema } from '../../../../../../contract/ids/entityIds.types'
import { Currency } from '../../../../../../contract/money/currency'
import { toMinorUnits } from '../../../../../../contract/money/minorUnits'
import { RailName } from '../../../../../../contract/rails/railTypes'
import { StablecoinReasonCode } from '../../../../../../contract/rails/reasonCodes'
import { buildCaseSummary } from '../../detail/caseDetailData'
import { CaseTable } from './CaseTable'

const meta = {
  component: CaseTable,
  args: {
    cases: [
      buildCaseSummary(),
      buildCaseSummary({
        id: caseIdSchema.parse('case-2'),
        reference: 'PAY-2',
        rail: RailName.Stablecoin,
        amount: toMinorUnits(2_500_000_000n),
        currency: Currency.Usdc,
        reasonCode: StablecoinReasonCode.WrongNetwork,
        route: CaseRoute.Agent,
        status: CaseStatus.Escalated,
        createdAt: '2026-03-01T09:00:00.000Z',
      }),
      buildCaseSummary({
        id: caseIdSchema.parse('case-3'),
        reference: 'PAY-3',
        reasonCode: null,
        status: CaseStatus.Closed,
      }),
    ],
    status: CaseStatus.NeedsReview,
    now: new Date('2026-03-02T12:00:00.000Z'),
  },
} satisfies Meta<typeof CaseTable>

export default meta

type Story = StoryObj<typeof meta>

/** Both rails, each in its own currency scale, and a case without a reason code. */
export const Default: Story = {}
