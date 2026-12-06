import Link from 'next/link'

import type { TransactionView } from '../../../../../contract/api/ledgerApi.types'
import { formatTimestamp } from '../../../../components/labels/formatTime'
import { LEDGER_REASON_LABEL, type AccountHolder } from '../../../../components/labels/ledgerLabels'
import { TransactionEntry } from './TransactionEntry'

const CASE_LINK = 'Case'

/** One transaction: why it was posted, when, what it reverses, its case, and its entries. */
export function TransactionItem({
  transaction,
  customer,
}: {
  transaction: TransactionView
  customer: AccountHolder | undefined
}) {
  const reason = LEDGER_REASON_LABEL[transaction.reason]
  const time = formatTimestamp(transaction.createdAt)
  const reverses = transaction.reversesId ? `reverses ${transaction.reversesId}` : null
  const caseHref = transaction.caseId ? `/cases/${encodeURIComponent(transaction.caseId)}` : null

  const reversesNote = reverses ? <span className="text-sm text-muted">{reverses}</span> : null

  const caseLink = caseHref ? <Link href={caseHref}>{CASE_LINK}</Link> : null

  return (
    <>
      <p className="mb-2 flex flex-wrap items-baseline gap-3">
        <strong>{reason}</strong>
        <span className="text-sm text-muted">{time}</span>
        {reversesNote}
        {caseLink}
      </p>
      <ul className="grid gap-1">
        {/* Entries have no id; a posted transaction's entries never change or reorder, so the position is stable. */}
        {transaction.entries.map((entry, index) => (
          <TransactionEntry key={`${entry.accountName}-${index}`} entry={entry} customer={customer} />
        ))}
      </ul>
    </>
  )
}
