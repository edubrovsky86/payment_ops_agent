import { readFile } from 'node:fs/promises'

import { ValidationError } from '../../errors'
import { sepaScenarioSchema } from './sepaScenario'

import type { SepaScenario } from './sepaScenario'

/**
 * Validates scenario data.
 * @param data - parsed JSON
 * @returns the scenario
 * @throws ValidationError when the data is not a valid scenario
 */
export function parseScenario(data: unknown): SepaScenario {
  const result = sepaScenarioSchema.safeParse(data)
  if (!result.success) throw new ValidationError('Invalid SEPA scenario', { cause: result.error })

  return result.data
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
