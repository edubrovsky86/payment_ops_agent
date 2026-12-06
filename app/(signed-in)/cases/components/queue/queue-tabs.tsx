import Link from 'next/link'

import { cn } from '../../../../components/ui/class-names'

import type { QueueTab } from '../../case-filters'

/**
 * The queue's lists as links with their counts; the one shown is filled and marked `aria-current`. They stay on one
 * line, which scrolls sideways inside itself where it is narrow (beside a case, on a phone).
 */
export function QueueTabs({ tabs }: { tabs: readonly QueueTab[] }) {
  return (
    <nav aria-label="Case lists" className="min-w-0 overflow-x-auto">
      <ul className="flex gap-1">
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
