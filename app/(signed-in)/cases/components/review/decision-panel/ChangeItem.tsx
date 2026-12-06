import { type FixChange } from '../decision-summary/fixChanges'
import { ChangeValue } from './ChangeValue'

const WAS = 'Was '

/** One detail the fix corrects: its new value, and what it replaces when there was one. */
export function ChangeItem({ change }: { change: FixChange }) {
  const term = `New ${change.label.toLowerCase()}`
  const previous = change.was ? (
    <dd className="text-sm text-muted">
      {WAS}
      <ChangeValue value={change.was} isAccount={change.isAccount} />
    </dd>
  ) : null

  return (
    <div>
      <dt className="text-sm text-muted">{term}</dt>
      <dd>
        <ChangeValue value={change.value} isAccount={change.isAccount} />
      </dd>
      {previous}
    </div>
  )
}
