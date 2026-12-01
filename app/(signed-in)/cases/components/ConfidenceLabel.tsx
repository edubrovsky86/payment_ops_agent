import type { Confidence } from '../../../../contract/gateway/proposal'
import { CONFIDENCE_LABEL } from '../../../components/caseLabels'

/**
 * How sure the proposal's author is, as bold text. Not a `Badge`: confidence is a fact of the proposal shown inline
 * in its description list, not a status, and a coloured pill would compete with the case status beside it.
 */
export function ConfidenceLabel({ confidence }: { confidence: Confidence }) {
  return <span className="font-semibold">{CONFIDENCE_LABEL[confidence]}</span>
}
