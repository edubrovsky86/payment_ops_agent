import Link from 'next/link'

import { AuditDecision } from '../../../contract/cases/auditDecision'
import { FixAction } from '../../../contract/cases/fixAction'
import { type AuditQuery } from '../../../contract/api'
import { FilterSelect } from '../../components/FilterSelect'
import { AUDIT_DECISION_LABEL, FIX_ACTION_LABEL } from '../../components/caseLabels'
import styles from './AuditFilters.module.css'

const DECISION_OPTIONS = Object.values(AuditDecision).map((value) => ({ value, label: AUDIT_DECISION_LABEL[value] }))
const ACTION_OPTIONS = Object.values(FixAction).map((value) => ({ value, label: FIX_ACTION_LABEL[value] }))

/** Audit log filters. A plain GET form, so it works without client JavaScript. */
export function AuditFilters({ current }: { current: AuditQuery }) {
  return (
    <form method="get" action="/audit" className={styles.filters} aria-label="Filter audit log">
      <FilterSelect name="decision" label="Decision" options={DECISION_OPTIONS} selected={current.decision} />
      <FilterSelect name="action" label="Action" options={ACTION_OPTIONS} selected={current.action} />
      <button type="submit" className={styles.apply}>
        Apply filters
      </button>
      <Link href="/audit">Clear</Link>
    </form>
  )
}
