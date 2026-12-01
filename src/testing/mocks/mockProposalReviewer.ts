import { vi } from 'vitest'

import { notMocked } from './notMocked'

import type { ProposalReviewer } from '../../gateway/proposalReviewer'

/** `ProposalReviewer` whose methods are `vi.fn` mocks. Each throws until the test sets it up (`mockResolvedValue`, `mockImplementation`). */
export class MockProposalReviewer implements ProposalReviewer {
  public readonly approve = vi.fn<ProposalReviewer['approve']>(notMocked('ProposalReviewer.approve'))
  public readonly reject = vi.fn<ProposalReviewer['reject']>(notMocked('ProposalReviewer.reject'))
  public readonly preview = vi.fn<ProposalReviewer['preview']>(notMocked('ProposalReviewer.preview'))
  public readonly peek = vi.fn<ProposalReviewer['peek']>(notMocked('ProposalReviewer.peek'))
}
