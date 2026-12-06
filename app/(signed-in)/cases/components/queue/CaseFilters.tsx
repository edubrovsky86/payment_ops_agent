import Link from 'next/link'

import { CaseRoute } from '../../../../../contract/cases/caseEnums.consts'
import { RailName } from '../../../../../contract/rails/railTypes'
import { type CaseListQuery } from '../../../../../contract/api/caseListApi.types'
import { ROUTE_LABEL } from '../../../../components/labels/caseLabels'
import { RAIL_LABEL } from '../../../../components/labels/ledgerLabels'
import { FilterSelect } from '../../../../components/lists/FilterSelect'
import { Button } from '../../../../components/ui/Button'
import { HiddenValue } from '../../../../components/ui/form-controls/HiddenValue'

const RAIL_OPTIONS = Object.values(RailName).map((value) => ({ value, label: RAIL_LABEL[value] }))
const ROUTE_OPTIONS = Object.values(CaseRoute).map((value) => ({ value, label: ROUTE_LABEL[value] }))

/** Case queue filters by rail and route; the tabs choose the status. A plain GET form, so it works without client JavaScript. */
export function CaseFilters({ current }: { current: CaseListQuery }) {
  return (
    <form method="get" action="/cases" aria-label="Filter cases" className="flex flex-wrap items-end gap-3">
      {current.status ? <HiddenValue name="status" value={current.status} /> : null}
      <FilterSelect name="rail" label="Rail" options={RAIL_OPTIONS} selected={current.rail} />
      <FilterSelect name="route" label="Route" options={ROUTE_OPTIONS} selected={current.route} />
      <Button type="submit" variant="primary">
        Apply filters
      </Button>
      <Link href={current.status ? `/cases?status=${current.status}` : '/cases'}>Clear</Link>
    </form>
  )
}
