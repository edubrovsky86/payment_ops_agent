import { CustomerMessageQuote } from './CustomerMessageQuote'
import { FactSection } from './FactSection'

import type { CaseDetail } from '../../../../../../contract/api/caseDetailApi.types'

const TITLE = 'From the customer'

/** What the customer wrote, each message quoted as data with when it arrived. */
export function CustomerMessages({ messages }: { messages: CaseDetail['evidence']['customerMessages'] }) {
  return (
    <FactSection title={TITLE}>
      {messages.map((message, index) => (
        // Messages have no id and are only ever appended, so their position identifies them.
        <CustomerMessageQuote key={`${index}-${message.receivedAt}`} message={message} />
      ))}
    </FactSection>
  )
}
