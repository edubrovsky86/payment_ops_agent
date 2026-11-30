import fs from 'node:fs'
import path from 'node:path'

import { findImportSpecifiers, findModuleCycles } from './moduleCycles'
import type { ModuleGraph } from './moduleCycles'

const ROOT = path.resolve(import.meta.dirname, '..')
const SOURCE_DIRS = ['src', 'contract', 'app']
const SKIPPED_DIRS = new Set(['node_modules', '.next', '__tests__'])
const SOURCE_FILE = /\.tsx?$/
const APP_MODULE = 'app'
const CONTRACT_MODULE = 'contract'
const SRC_MODULE_PREFIX = `src${path.sep}`

/** A module is a top-level directory of `src/`, or `app` or `contract` as a whole. */
function moduleOf(file: string): string {
  const relative = path.relative(ROOT, file)
  if (relative.startsWith(SRC_MODULE_PREFIX)) return relative.split(path.sep)[1] ?? ''
  return relative.startsWith(`${CONTRACT_MODULE}${path.sep}`) ? CONTRACT_MODULE : APP_MODULE
}

function listSourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return SKIPPED_DIRS.has(entry.name) ? [] : listSourceFiles(full)
    return SOURCE_FILE.test(entry.name) ? [full] : []
  })
}

/** Relative imports only: a bare specifier is a package. */
function buildGraph(files: readonly string[]): ModuleGraph {
  const graph = new Map<string, Set<string>>()
  for (const file of files) {
    const from = moduleOf(file)
    const targets = graph.get(from) ?? new Set<string>()
    graph.set(from, targets)
    for (const specifier of findImportSpecifiers(fs.readFileSync(file, 'utf8'))) {
      if (!specifier.startsWith('.')) continue
      const target = moduleOf(path.resolve(path.dirname(file), specifier))
      if (target !== from && target !== '') targets.add(target)
    }
  }
  return graph
}

const files = SOURCE_DIRS.flatMap((dir) => listSourceFiles(path.join(ROOT, dir)))
const cycles = findModuleCycles(buildGraph(files))

if (cycles.length > 0) {
  process.stderr.write(`Module import cycles found:\n${cycles.map((group) => `  ${group.join(' <-> ')}`).join('\n')}\n`)
  process.exit(1)
}
process.stdout.write('No module import cycles.\n')
