import { describe, expect, it } from 'vitest'

import { RailAccountDirectory } from '../system-accounts'
import { MockLedgerReader } from '../../testing/mocks/mock-ledger-reader'
import { accountIdSchema } from '../../../contract/ids/entity-ids.types'
import { AccountKind } from '../../../contract/ledger/ledger-enums.consts'
import { Currency } from '../../../contract/money/currency'
import { RailName } from '../../../contract/rails/rail-types'

function directory(): { readonly accounts: RailAccountDirectory; readonly reader: MockLedgerReader } {
  const reader = new MockLedgerReader()

  reader.getAccountByName.mockImplementation((name) =>
    Promise.resolve({
      id: accountIdSchema.parse(`id-${name}`),
      name,
      kind: AccountKind.System,
      currency: Currency.Eur,
    }),
  )

  return { accounts: new RailAccountDirectory(reader), reader }
}

describe('RailAccountDirectory', () => {
  describe('before load', () => {
    it('refuses to answer, so no transaction runs without the accounts', () => {
      expect(() => directory().accounts.forRail(RailName.Sepa)).toThrow(
        'Rail accounts are not loaded: call load() before opening a transaction',
      )
    })
  })

  describe('after load', () => {
    it('gives the suspense and holds accounts of each rail and reads them only once', async () => {
      const { accounts, reader } = directory()

      await accounts.load()
      await accounts.load()

      expect({
        sepa: accounts.forRail(RailName.Sepa),
        stablecoin: accounts.forRail(RailName.Stablecoin),
        reads: reader.getAccountByName.mock.calls.length,
      }).toStrictEqual({
        sepa: { suspense: 'id-suspense_sepa', holds: 'id-holds_sepa' },
        stablecoin: { suspense: 'id-suspense_stable', holds: 'id-holds_stable' },
        reads: 4,
      })
    })
  })
})
