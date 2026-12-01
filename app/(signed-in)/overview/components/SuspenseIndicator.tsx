import { assertNever } from '../../../../contract/errors/appErrors'
import { SuspenseSummaryType } from '../overviewSummary'

import type { SuspenseSummary } from '../overviewSummary'

/** A summary that needs no attention. */
const NEUTRAL_CLASS = 'my-3.25 text-sm text-muted'
/** Suspense is empty and every case closed: the books ended as they should. */
const GOOD_CLASS = 'my-3.75 font-semibold text-success-fg'
/** Money in suspense that no open case explains. */
const BAD_CLASS = 'my-3.75 font-semibold text-danger-fg'

/** Says whether suspense is empty when every case is closed, which is how the books should end. */
export function SuspenseIndicator({ summary }: { summary: SuspenseSummary }) {
  const { text, className } = describe(summary)

  return (
    <p role="status" className={className} data-testid="suspense-indicator">
      {text}
    </p>
  )
}

function describe(summary: SuspenseSummary): { text: string; className: string } {
  switch (summary.type) {
    case SuspenseSummaryType.SuspenseCleared:
      return { text: 'Suspense is zero and every case is closed.', className: GOOD_CLASS }
    case SuspenseSummaryType.SuspenseEmptyCasesOpen:
      return { text: `Suspense is zero. ${summary.openCases} case(s) are still open.`, className: NEUTRAL_CLASS }
    case SuspenseSummaryType.SuspenseHeld:
      return { text: `Suspense holds money for ${summary.openCases} open case(s).`, className: NEUTRAL_CLASS }
    case SuspenseSummaryType.SuspenseUnexplained:
      return { text: 'Suspense is not zero but no case is open. Check the ledger.', className: BAD_CLASS }
    default:
      return assertNever(summary)
  }
}
