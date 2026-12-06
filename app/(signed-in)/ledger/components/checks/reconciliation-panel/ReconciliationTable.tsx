import type { ReconciliationResponse } from '../../../../../../contract/api/ledgerApi.types'
import { formatTimestamp } from '../../../../../components/labels/formatTime'
import { DataTable } from '../../../../../components/ui/data-table/DataTable'
import { TableBody } from '../../../../../components/ui/data-table/TableBody'
import { cn } from '../../../../../components/ui/classNames'
import { breakSummary, countBreaks, countChecks } from '../ledgerChecks'
import { ReconciliationTableHead } from './ReconciliationTableHead'
import { ReconciliationTableRow } from './ReconciliationTableRow'

const CAPTION = 'Settlement reconciliation'

/** Every check of every rail, folded under a one-line summary that opens on its own when a check shows a difference. */
export function ReconciliationTable({ reconciliation }: { reconciliation: ReconciliationResponse }) {
  const breaks = countBreaks(reconciliation)
  const checks = countChecks(reconciliation)
  const summaryClassName = cn('cursor-pointer font-semibold', breaks === 0 ? 'text-success-fg' : 'text-danger-fg')
  const summary = `${breakSummary(breaks, checks)} as of ${formatTimestamp(reconciliation.asOf)}.`
  const lines = reconciliation.rails.flatMap((rail) => rail.lines.map((line) => ({ rail, line })))

  return (
    <details open={breaks > 0}>
      <summary className={summaryClassName}>{summary}</summary>
      <div className="mt-3">
        <DataTable caption={CAPTION}>
          <ReconciliationTableHead />
          <TableBody>
            {lines.map(({ rail, line }) => (
              <ReconciliationTableRow key={`${rail.rail}:${line.check}`} rail={rail} line={line} />
            ))}
          </TableBody>
        </DataTable>
      </div>
    </details>
  )
}
