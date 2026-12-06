import { Pager } from '../../../../components/lists/pager'
import { listHref, pageRange } from '../../../../components/lists/search-filters'

import type { TransactionsResponse } from '../../../../../contract/api/ledger-api.types'

/** Where this page of the ledger sits, with links to the pages around it. */
export function TransactionsPager({ list }: { list: TransactionsResponse }) {
  const range = pageRange(list)

  if (range.first === 0) return null

  return (
    <Pager
      first={range.first}
      last={range.last}
      total={list.total}
      previousHref={list.page > 1 ? listHref('/ledger', { page: list.page - 1 }) : null}
      nextHref={range.last < list.total ? listHref('/ledger', { page: list.page + 1 }) : null}
    />
  )
}
