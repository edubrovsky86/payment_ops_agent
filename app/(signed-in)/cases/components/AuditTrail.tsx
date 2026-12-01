import type { CaseDetail } from '../../../../contract/api'
import { formatTimestamp } from '../../../components/formatTime'
import { Panel } from '../../../components/ui/Panel'

/** What happened on the case, oldest first. */
export function AuditTrail({ entries }: { entries: CaseDetail['auditTrail'] }) {
  return (
    <Panel title="Audit trail">
      <ol>
        {entries.map((entry) => (
          <li key={`${entry.at}-${entry.description}`}>
            {formatTimestamp(entry.at)}: {entry.description}
          </li>
        ))}
      </ol>
    </Panel>
  )
}
