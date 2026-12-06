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

/** The form's name and its controls' labels. */
const LABEL = { form: 'Filter cases', rail: 'Rail', route: 'Route', apply: 'Apply filters', clear: 'Clear' } as const

/** Case queue filters by rail and route; the tabs choose the status. A plain GET form, so it works without client JavaScript. */
export function CaseFilters({ current }: { current: CaseListQuery }) {
  const clearHref = current.status ? `/cases?status=${current.status}` : '/cases'

  const statusValue = current.status ? <HiddenValue name="status" value={current.status} /> : null

  return (
    <form method="get" action="/cases" aria-label={LABEL.form} className="flex flex-wrap items-end gap-3">
      {statusValue}
      <FilterSelect name="rail" label={LABEL.rail} options={RAIL_OPTIONS} selected={current.rail} />
      <FilterSelect name="route" label={LABEL.route} options={ROUTE_OPTIONS} selected={current.route} />
      <Button type="submit" variant="primary">
        {LABEL.apply}
      </Button>
      <Link href={clearHref}>{LABEL.clear}</Link>
    </form>
  )
}
