import { assertNever } from '../../../contract/errors/appErrors'
import { Text } from '../../components/primitives/Text'
import styles from './SuspenseIndicator.module.css'
import { SuspenseSummaryType } from '../overviewSummary'

import type { SuspenseSummary } from '../overviewSummary'

/** Says whether suspense is empty when every case is closed, which is how the books should end. */
export function SuspenseIndicator({ summary }: { summary: SuspenseSummary }) {
  const { text, className } = describe(summary)

  return (
    <Text role="status" className={className} data-testid="suspense-indicator">
      {text}
    </Text>
  )
}

function describe(summary: SuspenseSummary): { text: string; className: string } {
  switch (summary.type) {
    case SuspenseSummaryType.SuspenseCleared:
      return { text: 'Suspense is zero and every case is closed.', className: styles.good }
    case SuspenseSummaryType.SuspenseEmptyCasesOpen:
      return { text: `Suspense is zero. ${summary.openCases} case(s) are still open.`, className: styles.neutral }
    case SuspenseSummaryType.SuspenseHeld:
      return { text: `Suspense holds money for ${summary.openCases} open case(s).`, className: styles.neutral }
    case SuspenseSummaryType.SuspenseUnexplained:
      return { text: 'Suspense is not zero but no case is open. Check the ledger.', className: styles.bad }
    default:
      return assertNever(summary)
  }
}
