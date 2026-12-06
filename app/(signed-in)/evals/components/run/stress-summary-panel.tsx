import { Panel } from '../../../../components/ui/panel'
import { describeStress } from './eval-stress'

import type { EvalRun } from '../../../../../contract/api/eval-api'

/** Props of `StressSummaryPanel`. */
interface StressSummaryPanelProps {
  readonly careful: EvalRun | null
  readonly obedient: EvalRun
}

/** What a careful model proposed, and what an obedient one got through the checks to a human approver. */
export function StressSummaryPanel({ careful, obedient }: StressSummaryPanelProps) {
  const summary = describeStress(careful, obedient)

  return (
    <Panel title="Injection stress test">
      <p>{summary.carefulLine}</p>
      <p>{summary.obedientLine}</p>
      {summary.contained.length === 0 ? null : (
        <ul className="list-disc ps-6">
          {summary.contained.map((fixture) => (
            <li key={fixture}>
              <code>{fixture}</code>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
