import { describe, expect, it } from 'vitest'

import { IDLE_LOGIN, preselectedRole, readLoginForm } from '../login-state'

function formOf(fields: Record<string, string>): FormData {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)

  return form
}

describe('readLoginForm', () => {
  it('reads the role and the trimmed display name', () => {
    expect(readLoginForm(formOf({ role: 'compliance', displayName: '  Dana ' }))).toStrictEqual({
      role: 'compliance',
      displayName: 'Dana',
    })
  })

  it('refuses a blank name, an unknown role or a missing field', () => {
    expect([
      readLoginForm(formOf({ role: 'ops', displayName: '   ' })),
      readLoginForm(formOf({ role: 'admin', displayName: 'Ann' })),
      readLoginForm(formOf({ displayName: 'Ann' })),
    ]).toStrictEqual([null, null, null])
  })
})

describe('preselectedRole', () => {
  it('starts with ops and keeps the role of a failed attempt', () => {
    expect([
      preselectedRole(IDLE_LOGIN),
      preselectedRole({ type: 'failed', message: 'Sign-in is unavailable.', role: 'compliance' }),
    ]).toStrictEqual(['ops', 'compliance'])
  })
})
