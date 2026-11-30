import type { EvidenceBundle } from '../../../contract/cases/evidenceBundle'
import { formatTimestamp } from '../../components/formatTime'
import { RAIL_LABEL } from '../../components/ledgerLabels'
import { MoneyText } from '../../components/MoneyText'
import { Panel } from '../../components/Panel'
import styles from './EvidencePanel.module.css'

/** Everything known about the failed payment. Customer text is shown as quoted data, never as instructions. */
export function EvidencePanel({ evidence }: { evidence: EvidenceBundle }) {
  const { payment } = evidence

  return (
    <Panel title="Evidence">
      <h3 className={styles.heading}>Payment</h3>
      <dl className={styles.facts}>
        <dt>Rail</dt>
        <dd>{RAIL_LABEL[payment.rail]}</dd>
        <dt>Amount</dt>
        <dd>
          <MoneyText money={{ amount: payment.amount, currency: payment.currency }} />
        </dd>
        <dt>Debtor</dt>
        <dd>
          {payment.debtor.name} ({payment.debtor.account})
        </dd>
        <dt>Creditor</dt>
        <dd>
          {payment.creditor.name} ({payment.creditor.account})
        </dd>
        <dt>Remittance</dt>
        <dd>{payment.remittanceText}</dd>
        <dt>Debited account</dt>
        <dd>{evidence.debtorAccount.holderName}</dd>
      </dl>

      <h3 className={styles.heading}>Rail events</h3>
      <ul className={styles.list}>
        {evidence.events.map((event) => (
          <li key={event.id}>
            {formatTimestamp(event.occurredAt)}: {event.type}
            {event.reasonCode ? ` (${event.reasonCode})` : ''}
          </li>
        ))}
      </ul>

      <h3 className={styles.heading}>Customer messages</h3>
      {evidence.customerMessages.length === 0 ? <p className={styles.muted}>None.</p> : null}
      {evidence.customerMessages.map((message) => (
        <figure key={message.receivedAt} className={styles.message}>
          <blockquote className={styles.quote}>{message.text}</blockquote>
          <figcaption className={styles.muted}>
            Customer text, shown as data. Received {formatTimestamp(message.receivedAt)}.
          </figcaption>
        </figure>
      ))}

      <h3 className={styles.heading}>Case history</h3>
      <ul className={styles.list}>
        {evidence.caseHistory.map((entry) => (
          <li key={`${entry.at}-${entry.description}`}>
            {formatTimestamp(entry.at)}: {entry.description}
          </li>
        ))}
      </ul>
    </Panel>
  )
}
