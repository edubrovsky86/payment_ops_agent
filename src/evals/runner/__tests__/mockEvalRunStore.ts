import { vi } from 'vitest'

import { notMocked } from '../../../testing/mocks/notMocked'

import type { EvalRunStore } from '../evalRunStore'

/** `EvalRunStore` whose methods are `vi.fn` mocks. Each throws until the test sets it up (`mockResolvedValue`, `mockImplementation`). */
export class MockEvalRunStore implements EvalRunStore {
  public readonly save = vi.fn<EvalRunStore['save']>(notMocked('EvalRunStore.save'))
  public readonly lastPassingRun = vi.fn<EvalRunStore['lastPassingRun']>(notMocked('EvalRunStore.lastPassingRun'))
  public readonly latestBatch = vi.fn<EvalRunStore['latestBatch']>(notMocked('EvalRunStore.latestBatch'))
}
