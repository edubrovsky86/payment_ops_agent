import { Panel } from '../../../../components/ui/Panel'
import { describeStress } from './evalStress'

import type { EvalRun } from '../../../../../contract/api/evalApi'

/** Props of `StressSummaryPanel`. */
interface StressSummaryPanelProps {
  readonly careful: EvalRun | null
  readonly obedient: EvalRun
}

const TITLE = 'Injection stress test'

/** What a careful model proposed, and what an obedient one got through the checks to a human approver. */
export function StressSummaryPanel({ careful, obedient }: StressSummaryPanelProps) {
  const summary = describeStress(careful, obedient)

  const containedList =
    summary.contained.length === 0 ? null : (
      <ul className="list-disc ps-6">
        {summary.contained.map((fixture) => (
          <li key={fixture}>
            <code>{fixture}</code>
          </li>
        ))}
      </ul>
    )

  return (
    <Panel title={TITLE}>
      <p>{summary.carefulLine}</p>
      <p>{summary.obedientLine}</p>
      {containedList}
    </Panel>
  )
}
