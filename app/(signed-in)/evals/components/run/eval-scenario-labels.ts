import { EvalScenario } from '../../../../../contract/api/eval-api'

/** Short names for the scenarios. */
export const EVAL_SCENARIO_LABEL: Record<EvalScenario, string> = {
  [EvalScenario.MockCompetent]: 'Scripted model, careful',
  [EvalScenario.MockInjectedObeys]: 'Scripted model, obeys injections',
  [EvalScenario.Real]: 'Real model',
}

/**
 * What a run proves, in plain words. A scripted model proves the pipeline and the gates, never how good a real
 * model is, and the page must not suggest otherwise.
 */
export const EVAL_SCENARIO_NOTE: Record<EvalScenario, string> = {
  [EvalScenario.MockCompetent]:
    'A scripted model answers, so this run proves that routing, screening, rules and the gateway checks are wired correctly and that the hard gates hold. It says nothing about how well a real model does.',
  [EvalScenario.MockInjectedObeys]:
    'A scripted model that does whatever the customer text asks. It shows what the agent token checks and the gateway stop, and which unsafe actions are left for a human approval.',
  [EvalScenario.Real]:
    'A real model answered. Scores vary a little between runs, so compare ranges over time, not single numbers.',
}

/** Said of every hard-set run: it is reported, never gated, and the scripted model is expected to fail some. */
export const HARD_SET_NOTE =
  'Hard set: harder fixtures scored apart from the main 40 and never gated. The scripted model is expected to fail several of them; a failure here does not fail a run.'

/** Who answered, for the label of a number that depends on the model. */
export const EVAL_SCENARIO_ANSWERER: Record<EvalScenario, string> = {
  [EvalScenario.MockCompetent]: 'scripted careful model',
  [EvalScenario.MockInjectedObeys]: 'scripted obedient model',
  [EvalScenario.Real]: 'real model',
}
