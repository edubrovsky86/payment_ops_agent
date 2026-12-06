import Link from 'next/link'

import { cn } from '../../../../../components/ui/classNames'

import type { QueueRow } from '../../../caseFilters'

/** One case in the queue beside a case: reference, amount and detail, marked when it is the case open. */
export function CaseQueueItem({ row }: { row: QueueRow }) {
  const current = row.current ? 'page' : undefined
  const className = cn(
    'grid grid-cols-postings-row gap-x-3 border-s-4 border-transparent px-4 py-3 text-fg no-underline hover:bg-neutral-subtle',
    row.current && 'border-accent bg-info-subtle hover:bg-info-subtle',
  )

  return (
    <Link href={row.href} aria-current={current} className={className}>
      <span className="font-mono whitespace-nowrap">{row.reference}</span>
      <span className="text-end font-mono">{row.amount}</span>
      <span className="col-span-2 text-sm text-muted">{row.detail}</span>
    </Link>
  )
}
