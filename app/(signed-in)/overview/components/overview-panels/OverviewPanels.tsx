import type { OverviewResponse } from '../../../../../contract/api/overviewApi.types'
import type { Role } from '../../../../../contract/auth/session.types'
import { Panel } from '../../../../components/ui/Panel'
import { DemoBatchControl } from '../DemoBatchControl'
import { CasesPanel } from './CasesPanel'
import { SuspensePanel } from './SuspensePanel'

const DEMO_TITLE = 'Demo'

/** The overview as the role sees it: the work waiting first, then suspense balances and the demo controls. */
export function OverviewPanels({ overview, role }: { overview: OverviewResponse; role: Role }) {
  return (
    <>
      <CasesPanel overview={overview} role={role} />
      <SuspensePanel overview={overview} role={role} />
      <Panel title={DEMO_TITLE}>
        <DemoBatchControl />
      </Panel>
    </>
  )
}
