import { EvalCategory, EvalConfig, EvalGatewayDecision } from '../../src/api-contract'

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

/** Column headings of the score table. A scripted model's rate checks the wiring and is not the agent's result. */
export const EVAL_COLUMN_HEADING = {
  rulesOnly: 'Rules only (real code)',
  rulesAndAgentScripted: 'Rules + agent (wiring check, scripted model)',
  rulesAndAgentReal: 'Rules + agent',
} as const
