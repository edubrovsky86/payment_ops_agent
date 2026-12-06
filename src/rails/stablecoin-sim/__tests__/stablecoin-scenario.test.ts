import { readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  DEFAULT_CONFIRMATION_INTERVAL_MS,
  loadStablecoinScenario,
  networksOf,
  parseStablecoinScenario,
} from '../stablecoin-scenario'

const SCENARIO_DIR = fileURLToPath(new URL('../../../../scenarios/stablecoin/', import.meta.url))

describe('stablecoin scenario', () => {
  it('fills defaults for an empty scenario', () => {
    expect(parseStablecoinScenario({})).toStrictEqual({
      confirmationIntervalMs: DEFAULT_CONFIRMATION_INTERVAL_MS,
      flaggedAddresses: [],
      networkAddresses: {},
      droppedPayments: [],
    })
  })

  it.each([
    ['an unknown network', { networkAddresses: { dogechain: ['0xabc'] } }],
    ['a network with one address instead of a list', { networkAddresses: { base: '0xabc' } }],
    ['a misspelled key', { flaggedAddress: [] }],
    ['a non-positive interval', { confirmationIntervalMs: 0 }],
  ])('rejects %s', (_label, json) => {
    expect(() => parseStablecoinScenario(json)).toThrow()
  })

  describe('networksOf', () => {
    const SHARED = '0x2222222222222222222222222222222222222222'
    const BASE_ONLY = '0x1111111111111111111111111111111111111111'
    const scenario = parseStablecoinScenario({ networkAddresses: { base: [BASE_ONLY, SHARED], ethereum: [SHARED] } })

    it.each([
      ['an address on one network', BASE_ONLY, ['base']],
      ['an address on two networks, in network order', SHARED, ['ethereum', 'base']],
      ['an address written in another case', SHARED.toUpperCase().replace('0X', '0x'), ['ethereum', 'base']],
      ['an unlisted address as no network', '0x3333333333333333333333333333333333333333', []],
    ])('finds %s', (_label, address, networks) => {
      expect(networksOf(scenario, address)).toStrictEqual(networks)
    })
  })

  it('loads every scenario file in scenarios/stablecoin', async () => {
    const files = (await readdir(SCENARIO_DIR)).filter((file) => file.endsWith('.json'))

    const scenarios = await Promise.all(files.map((file) => loadStablecoinScenario(`${SCENARIO_DIR}${file}`)))

    expect(scenarios.length).toBeGreaterThan(0)
  })
})
