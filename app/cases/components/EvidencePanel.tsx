import type { EvidenceBundle } from '../../../contract/cases/evidenceBundle'
import { formatTimestamp } from '../../components/formatTime'
import { RAIL_LABEL } from '../../components/ledgerLabels'
import { MoneyText } from '../../components/MoneyText'
import { Description, DescriptionList, Term } from '../../components/primitives/DescriptionList'
import { Heading } from '../../components/primitives/Heading'
import { List, ListItem } from '../../components/primitives/List'
import { Panel } from '../../components/primitives/Panel'
import { Quote } from '../../components/primitives/Quote'
import { Text } from '../../components/primitives/Text'
import styles from './EvidencePanel.module.css'

/** Everything known about the failed payment. Customer text is shown as quoted data, never as instructions. */
export function EvidencePanel({ evidence }: { evidence: EvidenceBundle }) {
  const { payment } = evidence

  return (
    <Panel title="Evidence">
      <Heading level="subsection" className={styles.heading}>
        Payment
      </Heading>
      <DescriptionList className={styles.facts}>
        <Term>Rail</Term>
        <Description>{RAIL_LABEL[payment.rail]}</Description>
        <Term>Amount</Term>
        <Description>
          <MoneyText money={{ amount: payment.amount, currency: payment.currency }} />
        </Description>
        <Term>Debtor</Term>
        <Description>
          {payment.debtor.name} ({payment.debtor.account})
        </Description>
        <Term>Creditor</Term>
        <Description>
          {payment.creditor.name} ({payment.creditor.account})
        </Description>
        <Term>Remittance</Term>
        <Description>{payment.remittanceText}</Description>
        <Term>Debited account</Term>
        <Description>{evidence.debtorAccount.holderName}</Description>
      </DescriptionList>

      <Heading level="subsection" className={styles.heading}>
        Rail events
      </Heading>
      <List className={styles.list}>
        {evidence.events.map((event) => (
          <ListItem key={event.id}>
            {formatTimestamp(event.occurredAt)}: {event.type}
            {event.reasonCode ? ` (${event.reasonCode})` : ''}
          </ListItem>
        ))}
      </List>

      <Heading level="subsection" className={styles.heading}>
        Customer messages
      </Heading>
      {evidence.customerMessages.length === 0 ? <Text className={styles.muted}>None.</Text> : null}
      {evidence.customerMessages.map((message) => (
        <Quote
          key={message.receivedAt}
          caption={<>Customer text, shown as data. Received {formatTimestamp(message.receivedAt)}.</>}
        >
          {message.text}
        </Quote>
      ))}

      <Heading level="subsection" className={styles.heading}>
        Case history
      </Heading>
      <List className={styles.list}>
        {evidence.caseHistory.map((entry) => (
          <ListItem key={`${entry.at}-${entry.description}`}>
            {formatTimestamp(entry.at)}: {entry.description}
          </ListItem>
        ))}
      </List>
    </Panel>
  )
}
