'use client'

import { ChangeValue } from './change-value'

import type { FixChange } from '../decision-summary/fix-changes'

/** The details the fix corrects, each with what it replaces. */
export function Changes({ changes }: { changes: readonly FixChange[] }) {
  return (
    <dl aria-label="What the fix changes" className="flex flex-col gap-2">
      {changes.map((change) => (
        <div key={change.label}>
          <dt className="text-sm text-muted">New {change.label.toLowerCase()}</dt>
          <dd>
            <ChangeValue value={change.value} isAccount={change.isAccount} />
          </dd>
          {change.was ? (
            <dd className="text-sm text-muted">
              Was <ChangeValue value={change.was} isAccount={change.isAccount} />
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  )
}
