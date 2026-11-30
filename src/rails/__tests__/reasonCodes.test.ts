import { describe, expect, it } from 'vitest'

import { isReasonCodeOfRail, reasonCodeSchema } from '../reasonCodes'
import { SepaReasonCode } from '../sepaReasonCode'
import { StablecoinReasonCode } from '../stablecoinReasonCode'
import { RailName } from '../../types/railName'

describe('reasonCodeSchema', () => {
  it('accepts every SEPA and stablecoin code and nothing else', () => {
    expect(Object.values(SepaReasonCode)).toHaveLength(9)

    expect(
      [...Object.values(SepaReasonCode), ...Object.values(StablecoinReasonCode)].every(
        (c) => reasonCodeSchema.safeParse(c).success,
      ),
    ).toBe(true)

    expect(reasonCodeSchema.safeParse('XX99').success).toBe(false)
  })
})

describe('isReasonCodeOfRail', () => {
  it('tells which rail a code belongs to', () => {
    expect(isReasonCodeOfRail(RailName.Sepa, SepaReasonCode.ClosedAccount)).toBe(true)
    expect(isReasonCodeOfRail(RailName.Sepa, StablecoinReasonCode.WrongNetwork)).toBe(false)
    expect(isReasonCodeOfRail(RailName.Stablecoin, StablecoinReasonCode.WrongNetwork)).toBe(true)
  })
})
