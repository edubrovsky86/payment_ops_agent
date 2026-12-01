import type { CaseDetail } from '../../../contract/api'
import { formatTimestamp } from '../../components/formatTime'
import { List, ListItem } from '../../components/primitives/List'
import { Panel } from '../../components/primitives/Panel'

/** What happened on the case, oldest first. */
export function AuditTrail({ entries }: { entries: CaseDetail['auditTrail'] }) {
  return (
    <Panel title="Audit trail">
      <List ordered>
        {entries.map((entry) => (
          <ListItem key={`${entry.at}-${entry.description}`}>
            {formatTimestamp(entry.at)}: {entry.description}
          </ListItem>
        ))}
      </List>
    </Panel>
  )
}
