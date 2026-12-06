import { CaseStatus } from '../../contract/cases/case-enums.consts'
import { CASE_STATUS_LABEL } from './labels/case-labels'
import { Badge, type BadgeTone } from './ui/badge'

const STATUS_TONE: Record<CaseStatus, BadgeTone> = {
  [CaseStatus.New]: 'neutral',
  [CaseStatus.Processing]: 'info',
  [CaseStatus.NeedsReview]: 'warning',
  [CaseStatus.AwaitingInfo]: 'info',
  [CaseStatus.Escalated]: 'attention',
  [CaseStatus.Closed]: 'success',
}

/** A case status as a coloured label. The text carries the meaning, the colour only reinforces it. */
export function StatusBadge({ status }: { status: CaseStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{CASE_STATUS_LABEL[status]}</Badge>
}
