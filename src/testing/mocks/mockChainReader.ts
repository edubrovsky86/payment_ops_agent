import { attempt } from './attempt'
import type { ChainReader, ChainTransfer } from '../../agent/tools/chainReader'

/** In-memory chain reader: returns the transfers it was given and records the payment ids it was asked about. */
export class MockChainReader implements ChainReader {
  constructor(transfers: Readonly<Record<string, ChainTransfer>> = {}) {
    this._transfers = new Map(Object.entries(transfers))
  }

  public readTransfer(paymentId: string): Promise<ChainTransfer | undefined> {
    return attempt(() => {
      this.reads.push(paymentId)
      return this._transfers.get(paymentId)
    })
  }

  public readonly reads: string[] = []
  private readonly _transfers: Map<string, ChainTransfer>
}
