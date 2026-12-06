import type { ProposalFormValues } from '../proposal-form-values/proposal-form-values'

export const BLANK: ProposalFormValues = {
  action: 'return_to_sender',
  confidence: 'high',
  reasoning: 'The account is closed',
  creditorName: '',
  creditorAccount: '',
  network: '',
  message: '',
}
