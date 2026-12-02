import Link from 'next/link'

import { cn } from '../../../components/ui/classNames'

import type { QueueTab } from '../caseFilters'

/** The queue's lists as links with their counts; the one shown is filled and marked `aria-current`. */
export function QueueTabs({ tabs }: { tabs: readonly QueueTab[] }) {
  return (
    <nav aria-label="Case lists">
      <ul className="flex flex-wrap gap-1">
        {tabs.map((tab) => (
          <li key={tab.status}>
            <Link
              href={tab.href}
              aria-current={tab.current ? 'page' : undefined}
              className={cn(
                'block rounded-full px-3 py-1 font-medium whitespace-nowrap text-muted no-underline hover:bg-neutral-subtle hover:text-fg',
                tab.current && 'bg-info-subtle text-info-fg hover:bg-info-subtle hover:text-info-fg',
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
