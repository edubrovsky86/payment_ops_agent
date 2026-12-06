/** Public API of `src/evals`: what other modules may import. Everything else in the module is internal. */

export { toEvalRun } from './eval-run-mapper'
export type { EvalSetRuns } from './eval-runner'
export { judgeAndSave } from './eval-verdict/eval-verdict'
export type { EvalRunStore } from './stored-eval-run.types'
