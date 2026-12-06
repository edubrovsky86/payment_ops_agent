import { QueueTabLink } from './QueueTabLink'

import type { QueueTab } from '../../../caseFilters'

const LABEL = 'Case lists'

/**
 * The queue's lists as links with their counts; the one shown is filled and marked `aria-current`. They stay on one
 * line, which scrolls sideways inside itself where it is narrow (beside a case, on a phone).
 */
export function QueueTabs({ tabs }: { tabs: readonly QueueTab[] }) {
  return (
    <nav aria-label={LABEL} className="min-w-0 overflow-x-auto">
      <ul className="flex gap-1">
        {tabs.map((tab) => (
          <li key={tab.status}>
            <QueueTabLink tab={tab} />
          </li>
        ))}
      </ul>
    </nav>
  )
}
