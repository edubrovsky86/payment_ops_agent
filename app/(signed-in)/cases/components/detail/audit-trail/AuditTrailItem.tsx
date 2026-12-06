import type { CaseDetail } from '../../../../../../contract/api/caseDetailApi.types'
import { AuditDecision } from '../../../../../../contract/cases/caseEnums.consts'
import { auditActorText, auditEventText, FIX_ACTION_LABEL } from '../../../../../components/labels/caseLabels'
import { formatTimestamp } from '../../../../../components/labels/formatTime'

const BLOCKED = 'Blocked: '

/** One audit entry: when, who, what (and the fix it was about), then the reason, marked when it was blocked. */
export function AuditTrailItem({ entry }: { entry: CaseDetail['auditTrail'][number] }) {
  const time = formatTimestamp(entry.at)
  const actor = auditActorText(entry.actor)
  const action = entry.action ? `, ${FIX_ACTION_LABEL[entry.action]}` : ''
  const what = `: ${auditEventText(entry.event)}${action}. `
  const blocked = entry.decision === AuditDecision.Blocked

  const blockedNote = blocked ? <strong className="text-danger-fg">{BLOCKED}</strong> : null

  return (
    <li className="flex flex-col">
      <span className="text-sm text-muted">{time}</span>
      <span>
        <strong>{actor}</strong>
        {what}
        {blockedNote}
        {entry.reason}
      </span>
    </li>
  )
}
