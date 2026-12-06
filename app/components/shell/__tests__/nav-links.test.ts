import { describe, expect, it } from 'vitest'

import { isCurrentSection, navLinksFor } from '../nav-links'

describe('navLinksFor', () => {
  it('gives every role the overview, cases, ledger, audit and evals links', () => {
    expect(navLinksFor('ops').map((link) => link.href)).toStrictEqual(['/', '/cases', '/ledger', '/audit', '/evals'])
    expect(navLinksFor('compliance')).toStrictEqual(navLinksFor('ops'))
  })
})

describe('isCurrentSection', () => {
  it.each([
    ['/', '/', true],
    ['/', '/cases', false],
    ['/cases', '/cases/case-1', true],
    ['/cases', '/casesx', false],
    ['/ledger', '/cases', false],
  ])('%s on %s: %s', (href, pathname, expected) => {
    expect(isCurrentSection(href, pathname)).toBe(expected)
  })
})
