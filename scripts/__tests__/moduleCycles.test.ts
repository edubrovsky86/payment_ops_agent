import { describe, expect, it } from 'vitest'

import { findImportSpecifiers, findModuleCycles } from '../moduleCycles'

function graphOf(edges: Record<string, string[]>): Map<string, Set<string>> {
  return new Map(Object.entries(edges).map(([from, targets]) => [from, new Set(targets)]))
}

describe('findModuleCycles', () => {
  it('finds no cycle in an acyclic graph', () => {
    expect(findModuleCycles(graphOf({ a: ['b', 'c'], b: ['c'], c: [] }))).toEqual([])
  })

  it('finds a two-module cycle', () => {
    expect(findModuleCycles(graphOf({ a: ['b'], b: ['a'], c: ['a'] }))).toEqual([['a', 'b']])
  })

  it('groups a cycle that passes through several modules', () => {
    expect(findModuleCycles(graphOf({ a: ['b'], b: ['c'], c: ['a', 'd'], d: [] }))).toEqual([['a', 'b', 'c']])
  })

  it('reports separate cycles separately', () => {
    expect(findModuleCycles(graphOf({ a: ['b'], b: ['a'], x: ['y'], y: ['x'] }))).toEqual([
      ['a', 'b'],
      ['x', 'y'],
    ])
  })

  it('ignores a module importing itself', () => {
    expect(findModuleCycles(graphOf({ a: ['a'] }))).toEqual([])
  })
})

describe('findImportSpecifiers', () => {
  it('reads import, type import, export-from and side-effect imports', () => {
    const source = [
      "import { a } from './a'",
      "import type { B } from '../b'",
      "export * from './c'",
      "import './d.css'",
      "import { z } from 'zod'",
    ].join('\n')
    expect(findImportSpecifiers(source)).toEqual(['./a', '../b', './c', './d.css', 'zod'])
  })
})
