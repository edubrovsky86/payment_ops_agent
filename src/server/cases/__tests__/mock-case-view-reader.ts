import { vi } from 'vitest'

import { notMocked } from '../../../testing/mocks/not-mocked'

import type { CaseViewReader } from '../case-view.repository'

/** `CaseViewReader` whose methods are `vi.fn` mocks. Each throws until the test sets it up (`mockResolvedValue`, `mockImplementation`). */
export class MockCaseViewReader implements CaseViewReader {
  public readonly findLatestProposal = vi.fn<CaseViewReader['findLatestProposal']>(
    notMocked('CaseViewReader.findLatestProposal'),
  )
  public readonly listCaseAudit = vi.fn<CaseViewReader['listCaseAudit']>(notMocked('CaseViewReader.listCaseAudit'))
  public readonly listAudit = vi.fn<CaseViewReader['listAudit']>(notMocked('CaseViewReader.listAudit'))
  public readonly countAudit = vi.fn<CaseViewReader['countAudit']>(notMocked('CaseViewReader.countAudit'))
}
