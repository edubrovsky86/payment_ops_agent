import { vi } from 'vitest'

import { notMocked } from './notMocked'

import type { LedgerReader } from '../../ledger'

/** `LedgerReader` whose methods are `vi.fn` mocks. Each throws until the test sets it up (`mockResolvedValue`, `mockImplementation`). */
export class MockLedgerReader implements LedgerReader {
  public readonly getBalance = vi.fn<LedgerReader['getBalance']>(notMocked('LedgerReader.getBalance'))
  public readonly getAccount = vi.fn<LedgerReader['getAccount']>(notMocked('LedgerReader.getAccount'))
  public readonly getAccountByName = vi.fn<LedgerReader['getAccountByName']>(notMocked('LedgerReader.getAccountByName'))
  public readonly listAccounts = vi.fn<LedgerReader['listAccounts']>(notMocked('LedgerReader.listAccounts'))
  public readonly listAccountBalances = vi.fn<LedgerReader['listAccountBalances']>(
    notMocked('LedgerReader.listAccountBalances'),
  )
  public readonly getTransaction = vi.fn<LedgerReader['getTransaction']>(notMocked('LedgerReader.getTransaction'))
  public readonly listTransactions = vi.fn<LedgerReader['listTransactions']>(notMocked('LedgerReader.listTransactions'))
  public readonly countTransactions = vi.fn<LedgerReader['countTransactions']>(
    notMocked('LedgerReader.countTransactions'),
  )
}
