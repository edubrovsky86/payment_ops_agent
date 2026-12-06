import Link from 'next/link'

import { cn } from '../../../../components/ui/class-names'
import { QueueTabs } from './queue-tabs'

import type { QueueRow, QueueTab } from '../../case-filters'

/** Props of `CaseQueueList`: the tabs, the rows, and a link to the whole list when it has more than this page. */
interface CaseQueueListProps {
  readonly tabs: readonly QueueTab[]
  readonly rows: readonly QueueRow[]
  readonly more: { readonly label: string; readonly href: string } | null
}

/** The queue beside a case: one tab's cases, the open one marked current, so the reviewer moves on without going back. */
export function CaseQueueList({ tabs, rows, more }: CaseQueueListProps) {
  return (
    <section aria-label="Case queue" className="flex flex-col gap-3">
      <QueueTabs tabs={tabs} />
      {rows.length === 0 ? <p className="text-muted">No cases in this list.</p> : null}
      <ul className="flex flex-col rounded-md border border-border bg-surface">
        {rows.map((row) => (
          <li key={row.id} className="border-b border-border last:border-b-0">
            <Link
              href={row.href}
              aria-current={row.current ? 'page' : undefined}
              className={cn(
                'grid grid-cols-postings-row gap-x-3 border-s-4 border-transparent px-4 py-3 text-fg no-underline hover:bg-neutral-subtle',
                row.current && 'border-accent bg-info-subtle hover:bg-info-subtle',
              )}
            >
              <span className="font-mono whitespace-nowrap">{row.reference}</span>
              <span className="text-end font-mono">{row.amount}</span>
              <span className="col-span-2 text-sm text-muted">{row.detail}</span>
            </Link>
          </li>
        ))}
      </ul>
      {more ? <Link href={more.href}>{more.label}</Link> : null}
    </section>
  )
}
