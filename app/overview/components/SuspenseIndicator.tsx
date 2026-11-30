import type { SuspenseSummary } from '../overviewSummary'
import styles from './SuspenseIndicator.module.css'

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
    case 'suspenseCleared':
      return { text: 'Suspense is zero and every case is closed.', className: styles.good }
    case 'suspenseEmptyCasesOpen':
      return { text: `Suspense is zero. ${summary.openCases} case(s) are still open.`, className: styles.neutral }
    case 'suspenseHeld':
      return { text: `Suspense holds money for ${summary.openCases} open case(s).`, className: styles.neutral }
    case 'suspenseUnexplained':
      return { text: 'Suspense is not zero but no case is open. Check the ledger.', className: styles.bad }
    default:
      return assertNever(summary)
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled suspense summary: ${JSON.stringify(value)}`)
}
