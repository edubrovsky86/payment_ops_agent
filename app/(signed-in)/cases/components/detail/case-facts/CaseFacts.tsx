import { SURFACE_CLASS } from '../../../../../components/ui/Panel'
import { cn } from '../../../../../components/ui/classNames'
import { screeningText } from '../case-narrative/screeningText'
import { whyHeading } from '../case-narrative/whyHeading'
import { CaseTimeline } from './CaseTimeline'
import { CustomerMessages } from './CustomerMessages'
import { FactSection, READABLE_CLASS } from './FactSection'
import { PaymentFacts } from './PaymentFacts'

import type { CaseDetail } from '../../../../../../contract/api/caseDetailApi.types'

const SCREENING_TITLE = 'Sanctions screening'

/** Said when the hold comes from a corrected beneficiary rather than a screening match on the payment. */
const HELD_RESEND = 'A proposed resend to a corrected beneficiary matched the sanctions list, so the money stays held.'

/**
 * What the reader needs to judge the case: the payment and its parties, why the fix was proposed, what the customer
 * said, and what happened in order. Text from outside (the payment reference, customer messages) is quoted as data,
 * never shown as the app's own words.
 */
export function CaseFacts({ detail }: { detail: Pick<CaseDetail, 'evidence' | 'proposal' | 'screeningMatch'> }) {
  const { evidence, proposal, screeningMatch } = detail
  const screened = screeningMatch !== null || evidence.sanctionsHold
  const screening = screeningMatch ? screeningText(screeningMatch) : HELD_RESEND
  const why = proposal ? { title: whyHeading(proposal.proposal.action), text: proposal.proposal.reasoning } : null
  const hasMessages = evidence.customerMessages.length > 0

  const screeningSection = screened ? (
    <FactSection title={SCREENING_TITLE}>
      <p className={READABLE_CLASS}>{screening}</p>
    </FactSection>
  ) : null

  const whySection = why ? (
    <FactSection title={why.title}>
      <p className={READABLE_CLASS}>{why.text}</p>
    </FactSection>
  ) : null

  const messagesSection = hasMessages ? <CustomerMessages messages={evidence.customerMessages} /> : null

  return (
    <div className={cn(SURFACE_CLASS, 'flex flex-col gap-6 p-6')}>
      <PaymentFacts payment={evidence.payment} />

      {screeningSection}

      {whySection}

      {messagesSection}

      <CaseTimeline evidence={evidence} />
    </div>
  )
}
