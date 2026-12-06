import Link from 'next/link'

import { AuditDecision, FixAction } from '../../../../contract/cases/case-enums.consts'
import { type AuditQuery } from '../../../../contract/api/audit-api.types'
import { FilterSelect } from '../../../components/lists/filter-select'
import { Button } from '../../../components/ui/button'
import { AUDIT_DECISION_LABEL, FIX_ACTION_LABEL } from '../../../components/labels/case-labels'

const DECISION_OPTIONS = Object.values(AuditDecision).map((value) => ({ value, label: AUDIT_DECISION_LABEL[value] }))
const ACTION_OPTIONS = Object.values(FixAction).map((value) => ({ value, label: FIX_ACTION_LABEL[value] }))

/** Audit log filters. A plain GET form, so it works without client JavaScript. */
export function AuditFilters({ current }: { current: AuditQuery }) {
  return (
    <form method="get" action="/audit" aria-label="Filter audit log" className="mb-4 flex flex-wrap items-end gap-3">
      <FilterSelect name="decision" label="Decision" options={DECISION_OPTIONS} selected={current.decision} />
      <FilterSelect name="action" label="Action" options={ACTION_OPTIONS} selected={current.action} />
      <Button type="submit" variant="primary">
        Apply filters
      </Button>
      <Link href="/audit">Clear</Link>
    </form>
  )
}
