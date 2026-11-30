import { describe, expect, it } from 'vitest'

import { IDLE_LOGIN, loginReducer } from '../loginState'

describe('loginReducer', () => {
  it('goes from idle to submitting to signed in', () => {
    const session = { role: 'ops', displayName: 'Ann' } as const
    const submitting = loginReducer(IDLE_LOGIN, { type: 'submitted' })

    expect(submitting).toEqual({ type: 'submitting' })
    expect(loginReducer(submitting, { type: 'succeeded', session })).toEqual({ type: 'signedIn', session })
  })

  it('shows the failure and lets the user try again', () => {
    const failed = loginReducer({ type: 'submitting' }, { type: 'failed', message: 'bad' })

    expect(failed).toEqual({ type: 'failed', message: 'bad' })
    expect(loginReducer(failed, { type: 'submitted' })).toEqual({ type: 'submitting' })
  })
})
