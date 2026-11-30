import type { AuditQuery } from '../../../src/api-contract'
import { getServerApiClient } from '../../api-client/serverApiClient'
import { settleCall } from '../../api-client/settleCall'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { AuditTable } from './AuditTable'

/** Loads the audit log for the filters and renders it with empty and error states. */
export async function AuditSection({ filters }: { filters: AuditQuery }) {
  const result = await settleCall(async () => (await getServerApiClient()).getAudit(filters))

  if (result.type === 'failed') return <ErrorState message={result.message} />
  if (result.value.rows.length === 0) return <EmptyState message="No audit entries match these filters." />

  return <AuditTable rows={result.value.rows} />
}
