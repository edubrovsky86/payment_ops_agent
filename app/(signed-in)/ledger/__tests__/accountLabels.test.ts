import { describe, expect, it } from 'vitest'

import { accountDisplayName } from '../accountLabels'

describe('accountDisplayName', () => {
  it('labels the funding accounts and leaves other names alone', () => {
    expect([accountDisplayName('funding_sepa'), accountDisplayName('suspense_sepa')]).toStrictEqual([
      'Demo funding (opening balances): funding_sepa',
      'suspense_sepa',
    ])
  })
})
