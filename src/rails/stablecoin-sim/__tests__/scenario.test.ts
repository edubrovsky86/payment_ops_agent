import { readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { DEFAULT_CONFIRMATION_INTERVAL_MS } from '../constants'
import { loadStablecoinScenario, parseStablecoinScenario } from '../scenario'

const SCENARIO_DIR = fileURLToPath(new URL('../../../../scenarios/stablecoin/', import.meta.url))

describe('stablecoin scenario', () => {
  it('fills defaults for an empty scenario', () => {
    expect(parseStablecoinScenario({})).toStrictEqual({
      confirmationIntervalMs: DEFAULT_CONFIRMATION_INTERVAL_MS,
      flaggedAddresses: [],
      addressNetworks: {},
      droppedPayments: [],
    })
  })

  it.each([
    ['an unknown network', { addressNetworks: { '0xabc': 'dogechain' } }],
    ['a misspelled key', { flaggedAddress: [] }],
    ['a non-positive interval', { confirmationIntervalMs: 0 }],
  ])('rejects %s', (_label, json) => {
    expect(() => parseStablecoinScenario(json)).toThrow()
  })

  it('loads every scenario file in scenarios/stablecoin', async () => {
    const files = (await readdir(SCENARIO_DIR)).filter((file) => file.endsWith('.json'))

    const scenarios = await Promise.all(files.map((file) => loadStablecoinScenario(`${SCENARIO_DIR}${file}`)))

    expect(scenarios.length).toBeGreaterThan(0)
  })
})
