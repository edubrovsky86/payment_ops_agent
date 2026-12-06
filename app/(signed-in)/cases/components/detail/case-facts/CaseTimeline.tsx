import { caseTimeline } from '../case-narrative/caseTimeline'
import { FactSection } from './FactSection'
import { TimelineEvent } from './TimelineEvent'

import type { CaseDetail } from '../../../../../../contract/api/caseDetailApi.types'

const TITLE = 'What happened'

/** What happened on the payment and the case, in order, each event with its time. */
export function CaseTimeline({ evidence }: { evidence: CaseDetail['evidence'] }) {
  const events = caseTimeline(evidence)

  return (
    <FactSection title={TITLE}>
      {/* Narrow: each time above its event. From `@md:` up: times in one column, events in the other. */}
      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 @md:grid-cols-facts @md:gap-y-1">
        {events.map((event) => (
          <TimelineEvent key={event.key} event={event} />
        ))}
      </dl>
    </FactSection>
  )
}
