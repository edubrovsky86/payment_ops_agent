import fs from 'node:fs'

/** Local env files, highest precedence first. A variable that is already set (by the shell or an earlier file) is kept. */
const ENV_FILES = ['.env.local', '.env']

/** Loads the local env files into `process.env`, for tools that have no `--env-file` flag (Vitest, Playwright). */
export function loadLocalEnv(): void {
  for (const file of ENV_FILES) if (fs.existsSync(file)) process.loadEnvFile(file)
}
