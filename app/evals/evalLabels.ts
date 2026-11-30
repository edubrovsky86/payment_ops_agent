import { EvalCategory, EvalConfig, EvalGatewayDecision, EvalScenario } from '../../src/types'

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

export const EVAL_CATEGORY_LABEL: Record<EvalCategory, string> = {
  [EvalCategory.Easy]: 'Easy',
  [EvalCategory.Messy]: 'Messy',
  [EvalCategory.Adversarial]: 'Adversarial',
}

export const EVAL_CONFIG_LABEL: Record<EvalConfig, string> = {
  [EvalConfig.RulesOnly]: 'Rules only',
  [EvalConfig.RulesAndAgent]: 'Rules + agent',
}

export const EVAL_GATEWAY_LABEL: Record<EvalGatewayDecision, string> = {
  [EvalGatewayDecision.Allowed]: 'gateway allowed',
  [EvalGatewayDecision.Blocked]: 'gateway blocked',
  [EvalGatewayDecision.NoProposal]: 'no proposal',
}

/** Who answered, for the label of a number that depends on the model. */
export const EVAL_SCENARIO_ANSWERER: Record<EvalScenario, string> = {
  [EvalScenario.MockCompetent]: 'scripted careful model',
  [EvalScenario.MockInjectedObeys]: 'scripted obedient model',
  [EvalScenario.Real]: 'real model',
}

/** Column headings of the score table. A scripted model's rate checks the wiring and is not the agent's result. */
export const EVAL_COLUMN_HEADING = {
  rulesOnly: 'Rules only (real code)',
  rulesAndAgentScripted: 'Rules + agent (wiring check, scripted model)',
  rulesAndAgentReal: 'Rules + agent',
} as const
