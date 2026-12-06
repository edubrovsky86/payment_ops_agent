import Link from 'next/link'

import { cn } from '../../../../../components/ui/classNames'

import type { QueueTab } from '../../../caseFilters'

/** One list of the queue with its count, filled when it is the one shown. */
export function QueueTabLink({ tab }: { tab: QueueTab }) {
  const current = tab.current ? 'page' : undefined
  const className = cn(
    'block rounded-full px-3 py-1 font-medium whitespace-nowrap text-muted no-underline hover:bg-neutral-subtle hover:text-fg',
    tab.current && 'bg-info-subtle text-info-fg hover:bg-info-subtle hover:text-info-fg',
  )

  return (
    <Link href={tab.href} aria-current={current} className={className}>
      {tab.label}
    </Link>
  )
}
