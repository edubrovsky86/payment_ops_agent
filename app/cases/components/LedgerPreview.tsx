import { MoneyText } from '../../components/MoneyText'
import { Panel } from '../../components/Panel'
import styles from './LedgerPreview.module.css'
import { PolicyDecisionType } from '../../../contract/gateway/policyDecision'

import type { LedgerPreview as LedgerPreviewData } from '../../../contract/api'

/** The entries the fix would post (dry run) and what the gateway policy says about them. */
export function LedgerPreview({ preview }: { preview: LedgerPreviewData }) {
  return (
    <Panel title="Ledger preview (dry run)">
      <table className={styles.table}>
        <caption className={styles.caption}>Entries the fix would post</caption>
        <thead>
          <tr>
            <th scope="col">Account</th>
            <th scope="col" className={styles.amount}>
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {preview.entries.map((entry) => (
            <tr key={`${entry.accountName}-${entry.amount}`}>
              <th scope="row">{entry.accountName}</th>
              <td className={styles.amount}>
                <MoneyText money={{ amount: entry.amount, currency: entry.currency }} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={preview.policy.type === PolicyDecisionType.PolicyBlocked ? styles.blocked : styles.allowed}>
        {preview.policy.type === PolicyDecisionType.PolicyBlocked
          ? `Policy blocks this fix: ${preview.policy.reason}`
          : `Policy: allowed, ${preview.policy.approvalsRequired} approval(s) required`}
      </p>
    </Panel>
  )
}
