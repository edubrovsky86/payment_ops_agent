import { SuspenseAgeBucket } from '../../../../../../contract/api/ledgerApi.types'
import { ColumnHeader } from '../../../../../components/ui/data-table/ColumnHeader'
import { TableHead } from '../../../../../components/ui/data-table/TableHead'
import { SUSPENSE_AGE_BUCKET_LABEL } from '../ledgerChecks'

const RAIL = 'Rail'
const TOTAL = 'Total'

const BUCKETS = Object.values(SuspenseAgeBucket)

/** The rail, one column per age bucket, and the total. */
export function SuspenseAgingTableHead() {
  return (
    <TableHead>
      <ColumnHeader>{RAIL}</ColumnHeader>
      {BUCKETS.map((bucket) => (
        <ColumnHeader key={bucket} align="end">
          {SUSPENSE_AGE_BUCKET_LABEL[bucket]}
        </ColumnHeader>
      ))}
      <ColumnHeader align="end">{TOTAL}</ColumnHeader>
    </TableHead>
  )
}
