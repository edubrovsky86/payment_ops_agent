import { Quote } from '../../../../../components/ui/Quote'
import { Fact } from '../Fact'
import { FactList } from '../FactList'
import { DATA_NOTE, FactSection } from './FactSection'
import { PartyText } from './PartyText'

import type { CaseDetail } from '../../../../../../contract/api/caseDetailApi.types'

const TITLE = 'Payment'

/** The terms of the payment's facts. */
const TERM = { from: 'From', to: 'To', reference: 'Reference' } as const

const REFERENCE_CAPTION = `Written by the sender. ${DATA_NOTE}`

/** Who paid whom, and the reference the sender wrote, quoted as data. */
export function PaymentFacts({ payment }: { payment: CaseDetail['evidence']['payment'] }) {
  return (
    <FactSection title={TITLE}>
      <FactList>
        <Fact term={TERM.from}>
          <PartyText party={payment.debtor} />
        </Fact>
        <Fact term={TERM.to}>
          <PartyText party={payment.creditor} />
        </Fact>
        <Fact term={TERM.reference}>
          <Quote caption={REFERENCE_CAPTION}>{payment.remittanceText}</Quote>
        </Fact>
      </FactList>
    </FactSection>
  )
}
