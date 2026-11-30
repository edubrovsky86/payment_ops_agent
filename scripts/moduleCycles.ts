/** A directed graph: each module maps to the modules it imports. */
export type ModuleGraph = ReadonlyMap<string, ReadonlySet<string>>

/** Matches the module specifier of `import ... from 'x'`, `export ... from 'x'` and `import 'x'`. */
const IMPORT_PATTERN = /(?:from|import)\s+'([^']+)'/g

/**
 * Lists the module specifiers a source file imports.
 * @param source - the text of a TypeScript file
 * @returns the specifiers in order of appearance
 */
export function findImportSpecifiers(source: string): readonly string[] {
  return Array.from(source.matchAll(IMPORT_PATTERN), (match) => match[1] ?? '')
}

/**
 * Finds the groups of modules that import each other, directly or through other modules (strongly connected
 * components with more than one module).
 * @param graph - module to the modules it imports
 * @returns each cycle group as a sorted list of module names, sorted by first name
 */
export function findModuleCycles(graph: ModuleGraph): readonly (readonly string[])[] {
  const nodes = new Set<string>(graph.keys())
  for (const targets of graph.values()) targets.forEach((target) => nodes.add(target))

  const index = new Map<string, number>()
  const lowLink = new Map<string, number>()
  const onStack = new Set<string>()
  const stack: string[] = []
  const cycles: string[][] = []
  let nextIndex = 0

  const visit = (node: string): void => {
    index.set(node, nextIndex)
    lowLink.set(node, nextIndex)
    nextIndex += 1
    stack.push(node)
    onStack.add(node)
    for (const target of graph.get(node) ?? []) {
      if (target === node) continue
      if (!index.has(target)) {
        visit(target)
        lowLink.set(node, Math.min(lowLink.get(node) ?? 0, lowLink.get(target) ?? 0))
      } else if (onStack.has(target)) {
        lowLink.set(node, Math.min(lowLink.get(node) ?? 0, index.get(target) ?? 0))
      }
    }
    if (lowLink.get(node) === index.get(node)) cycles.push(popComponent(stack, onStack, node))
  }

  for (const node of nodes) if (!index.has(node)) visit(node)
  return cycles.filter((group) => group.length > 1).sort((a, b) => (a[0] ?? '').localeCompare(b[0] ?? ''))
}

function popComponent(stack: string[], onStack: Set<string>, root: string): string[] {
  const group: string[] = []
  let member: string | undefined
  do {
    member = stack.pop()
    if (member === undefined) break
    onStack.delete(member)
    group.push(member)
  } while (member !== root)
  return group.sort()
}
