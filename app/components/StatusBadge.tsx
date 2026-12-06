import { CaseStatus } from '../../contract/cases/caseEnums.consts'
import { CASE_STATUS_LABEL } from './labels/caseLabels'
import { Badge, type BadgeTone } from './ui/Badge'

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
  const tone = STATUS_TONE[status]
  const label = CASE_STATUS_LABEL[status]

  return <Badge tone={tone}>{label}</Badge>
}
