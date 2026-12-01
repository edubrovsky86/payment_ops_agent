import Link from 'next/link'

import { CaseRoute, CaseStatus } from '../../../../contract/cases/caseEnums'
import { RailName } from '../../../../contract/rails/railTypes'
import { type CaseListQuery } from '../../../../contract/api'
import { CASE_STATUS_LABEL, ROUTE_LABEL } from '../../../components/caseLabels'
import { RAIL_LABEL } from '../../../components/ledgerLabels'
import { FilterSelect } from '../../../components/FilterSelect'
import { Button } from '../../../components/ui/Button'

const CASE_STATUS_OPTIONS = Object.values(CaseStatus).map((value) => ({ value, label: CASE_STATUS_LABEL[value] }))
const RAIL_OPTIONS = Object.values(RailName).map((value) => ({ value, label: RAIL_LABEL[value] }))
const ROUTE_OPTIONS = Object.values(CaseRoute).map((value) => ({ value, label: ROUTE_LABEL[value] }))

/** Case queue filters. A plain GET form, so it works without client JavaScript. */
export function CaseFilters({ current }: { current: CaseListQuery }) {
  return (
    <form method="get" action="/cases" aria-label="Filter cases" className="mb-4 flex flex-wrap items-end gap-3">
      <FilterSelect name="status" label="Status" options={CASE_STATUS_OPTIONS} selected={current.status} />
      <FilterSelect name="rail" label="Rail" options={RAIL_OPTIONS} selected={current.rail} />
      <FilterSelect name="route" label="Route" options={ROUTE_OPTIONS} selected={current.route} />
      <Button type="submit" variant="primary">
        Apply filters
      </Button>
      <Link href="/cases">Clear</Link>
    </form>
  )
}
