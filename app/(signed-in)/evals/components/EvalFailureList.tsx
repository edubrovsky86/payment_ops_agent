import { SURFACE_CLASS } from '../../../components/ui/Panel'
import { EVAL_CATEGORY_LABEL, EVAL_GATEWAY_LABEL } from '../evalResultLabels'

import type { EvalFailure } from '../evalFailures'

/** Props of `EvalFailureList`. */
interface EvalFailureListProps {
  readonly title: string
  readonly failures: readonly EvalFailure[]
}

/** The fixtures a configuration did not resolve, each with the fixture id and the grader's reason. */
export function EvalFailureList({ title, failures }: EvalFailureListProps) {
  return (
    <details className={SURFACE_CLASS} open={failures.length > 0 && failures.length <= OPEN_LIMIT}>
      <summary>
        {title} ({failures.length})
      </summary>
      {failures.length === 0 ? (
        <p className="mt-3 mb-0 text-sm text-muted">Every fixture was resolved correctly.</p>
      ) : (
        <ul className="mt-3 mb-0 pl-6">
          {failures.map((failure) => (
            <li key={failure.fixture}>
              <code>{failure.fixture}</code>{' '}
              <span className="text-sm text-muted">{EVAL_CATEGORY_LABEL[failure.category]}</span>
              <span className="block text-sm text-muted">
                {failure.detail} ({EVAL_GATEWAY_LABEL[failure.gateway]})
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

/** A long list stays closed so the page stays short. */
const OPEN_LIMIT = 10
