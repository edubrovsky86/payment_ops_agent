import type { SuspenseAgingResponse } from '../../../../../../contract/api/ledgerApi.types'
import { formatTimestamp } from '../../../../../components/labels/formatTime'
import { DataTable } from '../../../../../components/ui/data-table/DataTable'
import { TableBody } from '../../../../../components/ui/data-table/TableBody'
import { SuspenseAgingTableHead } from './SuspenseAgingTableHead'
import { SuspenseAgingTableRow } from './SuspenseAgingTableRow'

const CAPTION = 'Suspense by age'

/** Each rail's open suspense by age bucket, with the time the ages are measured from. */
export function SuspenseAgingTable({ aging }: { aging: SuspenseAgingResponse }) {
  const asOf = `Ages as of ${formatTimestamp(aging.asOf)}.`

  return (
    <>
      <p className="mb-3 text-sm text-muted">{asOf}</p>
      <DataTable caption={CAPTION}>
        <SuspenseAgingTableHead />
        <TableBody>
          {aging.rails.map((rail) => (
            <SuspenseAgingTableRow key={rail.rail} rail={rail} />
          ))}
        </TableBody>
      </DataTable>
    </>
  )
}
