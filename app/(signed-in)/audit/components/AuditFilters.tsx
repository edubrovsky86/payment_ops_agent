import Link from 'next/link'

import { AuditDecision, FixAction } from '../../../../contract/cases/caseEnums.consts'
import { type AuditQuery } from '../../../../contract/api/auditApi.types'
import { FilterSelect } from '../../../components/lists/FilterSelect'
import { Button } from '../../../components/ui/Button'
import { AUDIT_DECISION_LABEL, FIX_ACTION_LABEL } from '../../../components/labels/caseLabels'

const DECISION_OPTIONS = Object.values(AuditDecision).map((value) => ({ value, label: AUDIT_DECISION_LABEL[value] }))
const ACTION_OPTIONS = Object.values(FixAction).map((value) => ({ value, label: FIX_ACTION_LABEL[value] }))

/** The form's name and its controls' labels. */
const LABEL = {
  form: 'Filter audit log',
  decision: 'Decision',
  action: 'Action',
  apply: 'Apply filters',
  clear: 'Clear',
} as const

/** Audit log filters. A plain GET form, so it works without client JavaScript. */
export function AuditFilters({ current }: { current: AuditQuery }) {
  return (
    <form method="get" action="/audit" aria-label={LABEL.form} className="mb-4 flex flex-wrap items-end gap-3">
      <FilterSelect name="decision" label={LABEL.decision} options={DECISION_OPTIONS} selected={current.decision} />
      <FilterSelect name="action" label={LABEL.action} options={ACTION_OPTIONS} selected={current.action} />
      <Button type="submit" variant="primary">
        {LABEL.apply}
      </Button>
      <Link href="/audit">{LABEL.clear}</Link>
    </form>
  )
}
