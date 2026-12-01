import { Panel } from '../../../components/ui/Panel'
import { describeStress } from '../evalStress'

import type { EvalRun } from '../../../../contract/api'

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
      <p className="mt-0 mb-2">{summary.carefulLine}</p>
      <p className="mt-0 mb-2">{summary.obedientLine}</p>
      {summary.contained.length === 0 ? null : (
        <ul className="mt-2 mb-0 pl-6">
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
