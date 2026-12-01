import { MoneyText } from '../../../components/MoneyText'
import {
  Cell,
  ColumnHeader,
  DataTable,
  RowHeader,
  TableBody,
  TableHead,
  TableRow,
} from '../../../components/ui/DataTable'
import { Panel } from '../../../components/ui/Panel'
import { PolicyDecisionType } from '../../../../contract/gateway/policyDecision'

import type { LedgerPreview as LedgerPreviewData } from '../../../../contract/api'

/** The entries the fix would post (dry run) and what the gateway policy says about them. */
export function LedgerPreview({ preview }: { preview: LedgerPreviewData }) {
  return (
    <Panel title="Ledger preview (dry run)">
      <DataTable caption="Entries the fix would post">
        <TableHead>
          <ColumnHeader>Account</ColumnHeader>
          <ColumnHeader align="end">Amount</ColumnHeader>
        </TableHead>
        <TableBody>
          {preview.entries.map((entry) => (
            <TableRow key={`${entry.accountName}-${entry.amount}`}>
              <RowHeader>{entry.accountName}</RowHeader>
              <Cell align="end">
                <MoneyText money={{ amount: entry.amount, currency: entry.currency }} />
              </Cell>
            </TableRow>
          ))}
        </TableBody>
      </DataTable>
      {preview.policy.type === PolicyDecisionType.PolicyBlocked ? (
        <p className="my-3.75 font-semibold text-danger-fg">{`Policy blocks this fix: ${preview.policy.reason}`}</p>
      ) : (
        <p className="my-3.75 text-success-fg">{`Policy: allowed, ${preview.policy.approvalsRequired} approval(s) required`}</p>
      )}
    </Panel>
  )
}
