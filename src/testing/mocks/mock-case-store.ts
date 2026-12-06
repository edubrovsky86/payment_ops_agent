import { vi } from 'vitest'

import { notMocked } from './not-mocked'

import type { CaseStore } from '../../cases/case-store.types'

/** `CaseStore` whose methods are `vi.fn` mocks. Each throws until the test sets it up (`mockResolvedValue`, `mockImplementation`). */
export class MockCaseStore implements CaseStore {
  public readonly insert = vi.fn<CaseStore['insert']>(notMocked('CaseStore.insert'))
  public readonly findCase = vi.fn<CaseStore['findCase']>(notMocked('CaseStore.findCase'))
  public readonly findByPaymentId = vi.fn<CaseStore['findByPaymentId']>(notMocked('CaseStore.findByPaymentId'))
  public readonly listCases = vi.fn<CaseStore['listCases']>(notMocked('CaseStore.listCases'))
  public readonly countByStatus = vi.fn<CaseStore['countByStatus']>(notMocked('CaseStore.countByStatus'))
  public readonly countCases = vi.fn<CaseStore['countCases']>(notMocked('CaseStore.countCases'))
  public readonly countByRoute = vi.fn<CaseStore['countByRoute']>(notMocked('CaseStore.countByRoute'))
  public readonly claimNext = vi.fn<CaseStore['claimNext']>(notMocked('CaseStore.claimNext'))
  public readonly releaseCase = vi.fn<CaseStore['releaseCase']>(notMocked('CaseStore.releaseCase'))
  public readonly transition = vi.fn<CaseStore['transition']>(notMocked('CaseStore.transition'))
}
