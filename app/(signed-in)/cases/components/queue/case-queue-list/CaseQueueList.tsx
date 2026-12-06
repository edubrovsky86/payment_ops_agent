import Link from 'next/link'

import { QueueTabs } from '../queue-tabs/QueueTabs'
import { CaseQueueItem } from './CaseQueueItem'

import type { QueueRow, QueueTab } from '../../../caseFilters'

/** Props of `CaseQueueList`: the tabs, the rows, and a link to the whole list when it has more than this page. */
interface CaseQueueListProps {
  readonly tabs: readonly QueueTab[]
  readonly rows: readonly QueueRow[]
  readonly more: { readonly label: string; readonly href: string } | null
}

const LABEL = 'Case queue'
const NO_CASES = 'No cases in this list.'

/** The queue beside a case: one tab's cases, the open one marked current, so the reviewer moves on without going back. */
export function CaseQueueList({ tabs, rows, more }: CaseQueueListProps) {
  const emptyNote = rows.length === 0 ? <p className="text-muted">{NO_CASES}</p> : null

  const moreLink = more ? <Link href={more.href}>{more.label}</Link> : null

  return (
    <section aria-label={LABEL} className="flex flex-col gap-3">
      <QueueTabs tabs={tabs} />
      {emptyNote}
      <ul className="flex flex-col rounded-md border border-border bg-surface">
        {rows.map((row) => (
          <li key={row.id} className="border-b border-border last:border-b-0">
            <CaseQueueItem row={row} />
          </li>
        ))}
      </ul>
      {moreLink}
    </section>
  )
}
