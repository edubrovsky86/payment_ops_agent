import fs from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'

/** Local env files, lowest precedence first: `.env.local` overrides `.env`. */
const ENV_FILES = ['.env', '.env.local']

/**
 * Reads the local env files of a directory, for tools that have no `--env-file` flag (Vitest, Playwright).
 * It returns the values instead of loading them into `process.env`: callers take only what they need, because the
 * whole file would also set values such as `NODE_ENV=development` that break `next build`.
 * @param dir - the directory holding the env files (the repo root)
 * @returns every variable the files set, `.env.local` winning over `.env`; empty when neither file exists
 */
export function readLocalEnv(dir: string): Readonly<Record<string, string>> {
  const merged: Record<string, string> = {}

  for (const file of ENV_FILES) {
    const filePath = path.join(dir, file)
    if (!fs.existsSync(filePath)) continue

    for (const [name, value] of Object.entries(parseEnv(fs.readFileSync(filePath, 'utf8')))) {
      if (value !== undefined) merged[name] = value
    }
  }

  return merged
}
