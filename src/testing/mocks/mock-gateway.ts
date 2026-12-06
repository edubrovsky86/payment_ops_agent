import { vi } from 'vitest'

import { notMocked } from './not-mocked'

import type { Gateway } from '../../gateway/proposals/gateway.service'

/** `Gateway` whose methods are `vi.fn` mocks. Each throws until the test sets it up (`mockResolvedValue`, `mockImplementation`). */
export class MockGateway implements Gateway {
  public readonly submit = vi.fn<Gateway['submit']>(notMocked('Gateway.submit'))
  public readonly approve = vi.fn<Gateway['approve']>(notMocked('Gateway.approve'))
  public readonly reject = vi.fn<Gateway['reject']>(notMocked('Gateway.reject'))
  public readonly preview = vi.fn<Gateway['preview']>(notMocked('Gateway.preview'))
  public readonly peek = vi.fn<Gateway['peek']>(notMocked('Gateway.peek'))
}
