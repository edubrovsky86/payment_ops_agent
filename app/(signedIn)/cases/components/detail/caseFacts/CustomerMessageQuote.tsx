import { formatTimestamp } from '../../../../../components/labels/formatTime'
import { Quote } from '../../../../../components/ui/Quote'
import { DATA_NOTE, READABLE_CLASS } from './FactSection'

import type { CaseDetail } from '../../../../../../contract/api/caseDetailApi.types'

/** One message from the customer, quoted as data, with when it arrived. */
export function CustomerMessageQuote({ message }: { message: CaseDetail['evidence']['customerMessages'][number] }) {
  const caption = `Received ${formatTimestamp(message.receivedAt)}. ${DATA_NOTE}`

  return (
    <Quote className={READABLE_CLASS} caption={caption}>
      {message.text}
    </Quote>
  )
}
