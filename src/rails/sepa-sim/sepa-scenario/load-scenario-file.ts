import { readFile } from 'node:fs/promises'
import { ValidationError } from '../../../../contract/errors/app.errors'
import type { SepaScenario } from './sepa-scenario'
import { parseScenario } from './sepa-scenario'

async function readText(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8')
  } catch (cause) {
    throw new ValidationError(`Cannot read SEPA scenario file ${path}`, { cause })
  }
}

function parseJson(text: string, path: string): unknown {
  try {
    return JSON.parse(text)
  } catch (cause) {
    throw new ValidationError(`SEPA scenario file ${path} is not valid JSON`, { cause })
  }
}

/**
 * Reads and validates a scenario JSON file.
 * @param path - path of the file
 * @returns the scenario
 * @throws ValidationError when the file cannot be read, is not JSON, or is not a valid scenario
 */
export async function loadScenarioFile(path: string): Promise<SepaScenario> {
  const text = await readText(path)
  return parseScenario(parseJson(text, path))
}
