import { EVAL_CATEGORY_LABEL, EVAL_GATEWAY_LABEL } from '../evalResultLabels.consts'

import type { EvalFailure } from '../evalFailures'

/** One fixture that was not resolved: its id, its category and the grader's reason with the gateway's decision. */
export function EvalFailureItem({ failure }: { failure: EvalFailure }) {
  const category = EVAL_CATEGORY_LABEL[failure.category]
  const reason = `${failure.detail} (${EVAL_GATEWAY_LABEL[failure.gateway]})`

  return (
    <li>
      <code>{failure.fixture}</code> <span className="text-sm text-muted">{category}</span>
      <span className="block text-sm text-muted">{reason}</span>
    </li>
  )
}
