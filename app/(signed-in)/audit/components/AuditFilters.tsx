import Link from 'next/link'

import { AuditDecision, FixAction } from '../../../../contract/cases/caseEnums'
import { type AuditQuery } from '../../../../contract/api'
import { FilterSelect } from '../../../components/FilterSelect'
import { Button } from '../../../components/ui/Button'
import { Form } from '../../../components/ui/Form'
import { AUDIT_DECISION_LABEL, FIX_ACTION_LABEL } from '../../../components/caseLabels'
import styles from './AuditFilters.module.css'

const DECISION_OPTIONS = Object.values(AuditDecision).map((value) => ({ value, label: AUDIT_DECISION_LABEL[value] }))
const ACTION_OPTIONS = Object.values(FixAction).map((value) => ({ value, label: FIX_ACTION_LABEL[value] }))

/** Audit log filters. A plain GET form, so it works without client JavaScript. */
export function AuditFilters({ current }: { current: AuditQuery }) {
  return (
    <Form method="get" action="/audit" className={styles.filters} label="Filter audit log">
      <FilterSelect name="decision" label="Decision" options={DECISION_OPTIONS} selected={current.decision} />
      <FilterSelect name="action" label="Action" options={ACTION_OPTIONS} selected={current.action} />
      <Button type="submit" variant="primary">
        Apply filters
      </Button>
      <Link href="/audit">Clear</Link>
    </Form>
  )
}
