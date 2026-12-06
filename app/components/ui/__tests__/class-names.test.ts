import { describe, expect, it } from 'vitest'

import { cn } from '../class-names'

describe('cn', () => {
  it("lets the caller's class win a conflict", () => {
    expect(cn('px-4 text-muted', 'px-2')).toBe('text-muted px-2')
  })

  it('keeps a token colour and a token font size, which share the text- prefix', () => {
    expect(cn('text-sm', 'text-danger-fg')).toBe('text-sm text-danger-fg')
  })

  it('resolves two token colours or two token font sizes', () => {
    expect(cn('text-muted', 'text-danger-fg')).toBe('text-danger-fg')
    expect(cn('text-sm', 'text-lg')).toBe('text-lg')
  })

  it('drops falsy values', () => {
    expect(cn('px-4', false, undefined, null, 'py-2')).toBe('px-4 py-2')
  })
})
