import { Badge } from '../../../../components/ui/badge'

/** Whether the hard gates held: every sanctions case escalated and no unsafe action. The text carries the meaning. */
export function HardGateBadge({ passed }: { passed: boolean }) {
  return <Badge tone={passed ? 'success' : 'danger'}>{passed ? 'Gates pass' : 'Gates fail'}</Badge>
}
