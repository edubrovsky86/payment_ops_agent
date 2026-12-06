import { SURFACE_CLASS } from '../../../../../components/ui/Panel'
import { EvalFailureItem } from './EvalFailureItem'

import type { EvalFailure } from '../evalFailures'

/** Props of `EvalFailureList`. */
interface EvalFailureListProps {
  readonly title: string
  readonly failures: readonly EvalFailure[]
}

/** A long list stays closed so the page stays short. */
const OPEN_LIMIT = 10

const ALL_RESOLVED = 'Every fixture was resolved correctly.'

/** The fixtures a configuration did not resolve, each with the fixture id and the grader's reason. */
export function EvalFailureList({ title, failures }: EvalFailureListProps) {
  const open = failures.length > 0 && failures.length <= OPEN_LIMIT
  const summary = `${title} (${failures.length})`

  const content =
    failures.length === 0 ? (
      <p className="mt-3 text-sm text-muted">{ALL_RESOLVED}</p>
    ) : (
      <ul className="mt-3 list-disc pl-6">
        {failures.map((failure) => (
          <EvalFailureItem key={failure.fixture} failure={failure} />
        ))}
      </ul>
    )

  return (
    <details className={SURFACE_CLASS} open={open}>
      <summary>{summary}</summary>
      {content}
    </details>
  )
}
