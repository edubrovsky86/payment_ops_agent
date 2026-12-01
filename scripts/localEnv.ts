import fs from 'node:fs'
import { parseEnv } from 'node:util'

/** Local env files, highest precedence first. */
const ENV_FILES = ['.env.local', '.env']

/**
 * Reads one variable from the local env files, for tools that have no `--env-file` flag (Vitest, Playwright).
 * Only the named variable is read: loading the whole file would also set values such as `NODE_ENV=development`
 * that break `next build`.
 * @param name - the variable to read
 * @returns its value from the first file that sets it, or `undefined`
 */
export function localEnvValue(name: string): string | undefined {
  for (const file of ENV_FILES) {
    if (!fs.existsSync(file)) continue

    const value = parseEnv(fs.readFileSync(file, 'utf8'))[name]
    if (value !== undefined) return value
  }

  return undefined
}
