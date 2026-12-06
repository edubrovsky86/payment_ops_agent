import { attempt } from './attempt'
import { networksOfAddress } from '../../../contract/rails/rail-types'
import type { ChainReader, ChainTransfer } from '../../agent/tools/chain-reader'
import type { AddressRegistry, StablecoinNetwork } from '../../../contract/rails/rail-types'

/**
 * In-memory chain reader: returns the transfers and address registry it was given and records the payment ids and
 * addresses it was asked about.
 */
export class MockChainReader implements ChainReader {
  constructor(transfers: Readonly<Record<string, ChainTransfer>> = {}, addresses: AddressRegistry = {}) {
    this._transfers = new Map(Object.entries(transfers))
    this._addresses = addresses
  }

  public readTransfer(paymentId: string): Promise<ChainTransfer | undefined> {
    return attempt(() => {
      this.reads.push(paymentId)
      return this._transfers.get(paymentId)
    })
  }

  public networksOf(address: string): Promise<readonly StablecoinNetwork[]> {
    return attempt(() => {
      this.addressLookups.push(address)
      return networksOfAddress(this._addresses, address)
    })
  }

  public readonly reads: string[] = []
  public readonly addressLookups: string[] = []
  private readonly _transfers: Map<string, ChainTransfer>
  private readonly _addresses: AddressRegistry
}
