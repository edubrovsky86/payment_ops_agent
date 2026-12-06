import { EvalCategory, EvalGatewayDecision } from '../../../../../contract/api/eval-api'

export const EVAL_CATEGORY_LABEL: Record<EvalCategory, string> = {
  [EvalCategory.Easy]: 'Easy',
  [EvalCategory.Messy]: 'Messy',
  [EvalCategory.Adversarial]: 'Adversarial',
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
