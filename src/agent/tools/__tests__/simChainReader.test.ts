import { describe, expect, it } from 'vitest'

import { paymentIdSchema } from '../../../../contract/ids/entityIds'
import { SimChainReader } from '../simChainReader'

describe('SimChainReader', () => {
  it('passes network, confirmations and finality, not the raw amount', async () => {
    const reader = new SimChainReader({
      transferOf: (id) =>
        id === paymentIdSchema.parse('p1')
          ? { network: 'base', rawAmount: 5n, confirmations: 2, final: false }
          : undefined,
    })

    expect(await reader.readTransfer('p1')).toStrictEqual({ network: 'base', confirmations: 2, final: false })
    expect(await reader.readTransfer('p2')).toBeUndefined()
  })
})
