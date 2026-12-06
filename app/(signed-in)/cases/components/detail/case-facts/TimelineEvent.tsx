import { formatTimestamp } from '../../../../../components/labels/formatTime'

import type { TimelineEntry } from '../case-narrative/caseTimeline'

/** One event of the case and when it happened. */
export function TimelineEvent({ event }: { event: TimelineEntry }) {
  const time = formatTimestamp(event.at)

  return (
    <div className="grid @md:col-span-2 @md:grid-cols-subgrid">
      <dt className="text-sm text-muted @md:text-base">{time}</dt>
      <dd className="wrap-anywhere">{event.text}</dd>
    </div>
  )
}
