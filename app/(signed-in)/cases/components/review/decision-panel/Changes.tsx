import { type FixChange } from '../decision-summary/fixChanges'
import { ChangeItem } from './ChangeItem'

const LABEL = 'What the fix changes'

/** The details the fix corrects, each with what it replaces. */
export function Changes({ changes }: { changes: readonly FixChange[] }) {
  return (
    <dl aria-label={LABEL} className="flex flex-col gap-2">
      {changes.map((change) => (
        <ChangeItem key={change.label} change={change} />
      ))}
    </dl>
  )
}
