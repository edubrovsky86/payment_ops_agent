import type { CaseDetail } from '../../../../../../contract/api/caseDetailApi.types'
import { Panel } from '../../../../../components/ui/Panel'
import { AuditTrailItem } from './AuditTrailItem'

const TITLE = 'Audit trail'

/**
 * What happened on the case, oldest first, in the audit page's words: when, who, what (and the fix it was about), and
 * the reason. A blocked decision says so.
 */
export function AuditTrail({ entries }: { entries: CaseDetail['auditTrail'] }) {
  return (
    <Panel title={TITLE}>
      <ol className="flex flex-col gap-2">
        {entries.map((entry, index) => (
          // Entries have no id here and are only ever appended, so their position identifies them.
          <AuditTrailItem key={`${index}-${entry.at}`} entry={entry} />
        ))}
      </ol>
    </Panel>
  )
}
