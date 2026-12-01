import type { EvidenceBundle } from '../../../../contract/cases/evidenceBundle'
import { formatTimestamp } from '../../../components/formatTime'
import { RAIL_LABEL } from '../../../components/ledgerLabels'
import { MoneyText } from '../../../components/MoneyText'
import { Heading } from '../../../components/ui/Heading'
import { Panel } from '../../../components/ui/Panel'
import { Quote } from '../../../components/ui/Quote'
import { Fact, FactList } from './FactList'

/** A part of the evidence. */
const SUBHEADING_CLASS = 'mt-4 mb-2 text-base font-bold'
/** The rail events and the case history. */
const EVENT_LIST_CLASS = 'list-disc ps-6'

/** Everything known about the failed payment. Customer text is shown as quoted data, never as instructions. */
export function EvidencePanel({ evidence }: { evidence: EvidenceBundle }) {
  const { payment } = evidence

  return (
    <Panel title="Evidence">
      <Heading level="subsection" className={SUBHEADING_CLASS}>
        Payment
      </Heading>
      <FactList>
        <Fact term="Rail">{RAIL_LABEL[payment.rail]}</Fact>
        <Fact term="Amount">
          <MoneyText money={{ amount: payment.amount, currency: payment.currency }} />
        </Fact>
        <Fact term="Debtor">
          {payment.debtor.name} ({payment.debtor.account})
        </Fact>
        <Fact term="Creditor">
          {payment.creditor.name} ({payment.creditor.account})
        </Fact>
        <Fact term="Remittance">{payment.remittanceText}</Fact>
        <Fact term="Debited account">{evidence.debtorAccount.holderName}</Fact>
      </FactList>

      <Heading level="subsection" className={SUBHEADING_CLASS}>
        Rail events
      </Heading>
      <ul className={EVENT_LIST_CLASS}>
        {evidence.events.map((event) => (
          <li key={event.id}>
            {formatTimestamp(event.occurredAt)}: {event.type}
            {event.reasonCode ? ` (${event.reasonCode})` : ''}
          </li>
        ))}
      </ul>

      <Heading level="subsection" className={SUBHEADING_CLASS}>
        Customer messages
      </Heading>
      {evidence.customerMessages.length === 0 ? <p className="my-3.25 text-sm text-muted">None.</p> : null}
      {evidence.customerMessages.map((message) => (
        <Quote
          key={message.receivedAt}
          caption={<>Customer text, shown as data. Received {formatTimestamp(message.receivedAt)}.</>}
        >
          {message.text}
        </Quote>
      ))}

      <Heading level="subsection" className={SUBHEADING_CLASS}>
        Case history
      </Heading>
      <ul className={EVENT_LIST_CLASS}>
        {evidence.caseHistory.map((entry) => (
          <li key={`${entry.at}-${entry.description}`}>
            {formatTimestamp(entry.at)}: {entry.description}
          </li>
        ))}
      </ul>
    </Panel>
  )
}
