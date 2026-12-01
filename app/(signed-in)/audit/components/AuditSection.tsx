import { getServerApiClient } from '../../../api-client/serverApiClient'
import { settleCall, SectionResultType } from '../../../api-client/settleCall'
import { EmptyState } from '../../../components/EmptyState'
import { ErrorState } from '../../../components/ErrorState'
import { AuditTable } from './AuditTable'

import type { AuditQuery } from '../../../../contract/api'

/** Loads the audit log for the filters and renders it with empty and error states. */
export async function AuditSection({ filters }: { filters: AuditQuery }) {
  const result = await settleCall(async () => (await getServerApiClient()).getAudit(filters))

  if (result.type === SectionResultType.Failed) return <ErrorState role="alert" message={result.message} />
  if (result.value.rows.length === 0) return <EmptyState message="No audit entries match these filters." />

  return <AuditTable rows={result.value.rows} />
}
