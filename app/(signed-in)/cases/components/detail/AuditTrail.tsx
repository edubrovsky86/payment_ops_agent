import type { CaseDetail } from '../../../../../contract/api/caseDetailApi.types'
import { AuditDecision } from '../../../../../contract/cases/caseEnums.consts'
import { auditActorText, auditEventText, FIX_ACTION_LABEL } from '../../../../components/labels/caseLabels'
import { formatTimestamp } from '../../../../components/labels/formatTime'
import { Panel } from '../../../../components/ui/Panel'

/**
 * What happened on the case, oldest first, in the audit page's words: when, who, what (and the fix it was about), and
 * the reason. A blocked decision says so.
 */
export function AuditTrail({ entries }: { entries: CaseDetail['auditTrail'] }) {
  return (
    <Panel title="Audit trail">
      <ol className="flex flex-col gap-2">
        {entries.map((entry, index) => (
          // Entries have no id here and are only ever appended, so their position identifies them.
          <li key={`${index}-${entry.at}`} className="flex flex-col">
            <span className="text-sm text-muted">{formatTimestamp(entry.at)}</span>
            <span>
              <strong>{auditActorText(entry.actor)}</strong>: {auditEventText(entry.event)}
              {entry.action ? `, ${FIX_ACTION_LABEL[entry.action]}` : ''}.{' '}
              {entry.decision === AuditDecision.Blocked ? <strong className="text-danger-fg">Blocked: </strong> : null}
              {entry.reason}
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
