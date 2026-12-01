import type { CaseDetail } from '../../../../contract/api'
import { formatTimestamp } from '../../../components/formatTime'
import { Panel } from '../../../components/ui/Panel'

/** What happened on the case, oldest first. */
export function AuditTrail({ entries }: { entries: CaseDetail['auditTrail'] }) {
  return (
    <Panel title="Audit trail">
      <ol className="my-3.75 list-decimal ps-10">
        {entries.map((entry) => (
          <li key={`${entry.at}-${entry.description}`}>
            {formatTimestamp(entry.at)}: {entry.description}
          </li>
        ))}
      </ol>
    </Panel>
  )
}
