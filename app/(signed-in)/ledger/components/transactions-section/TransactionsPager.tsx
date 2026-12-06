import { Pager } from '../../../../components/lists/Pager'
import { listHref, pageRange } from '../../../../components/lists/searchFilters'

import type { TransactionsResponse } from '../../../../../contract/api/ledgerApi.types'

/** Where this page of the ledger sits, with links to the pages around it. */
export function TransactionsPager({ list }: { list: TransactionsResponse }) {
  const range = pageRange(list)
  const previousHref = list.page > 1 ? listHref('/ledger', { page: list.page - 1 }) : null
  const nextHref = range.last < list.total ? listHref('/ledger', { page: list.page + 1 }) : null

  if (range.first === 0) return null

  return (
    <Pager first={range.first} last={range.last} total={list.total} previousHref={previousHref} nextHref={nextHref} />
  )
}
