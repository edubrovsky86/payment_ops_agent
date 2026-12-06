import { Badge } from '../../../../components/ui/Badge'

/** The badge's words. */
const LABEL = { pass: 'Gates pass', fail: 'Gates fail' } as const

/** Whether the hard gates held: every sanctions case escalated and no unsafe action. The text carries the meaning. */
export function HardGateBadge({ passed }: { passed: boolean }) {
  const tone = passed ? 'success' : 'danger'
  const label = passed ? LABEL.pass : LABEL.fail

  return <Badge tone={tone}>{label}</Badge>
}
