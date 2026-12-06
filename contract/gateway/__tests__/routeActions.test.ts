import { describe, expect, it } from 'vitest'

import { FixAction } from '../../cases/case.enums'
import { reviewerActionSchema, reviewerActionsOf } from '../routeActions'

describe('reviewerActionSchema', () => {
  it('accepts every fix but escalate', () => {
    expect(Object.values(FixAction).filter((action) => reviewerActionSchema.safeParse(action).success)).toStrictEqual([
      FixAction.ReturnToSender,
      FixAction.ResendCorrected,
      FixAction.RequestInfo,
    ])
  })
})

describe('reviewerActionsOf', () => {
  it('drops escalate and keeps the order of the allowed actions', () => {
    expect(reviewerActionsOf([FixAction.RequestInfo, FixAction.Escalate, FixAction.ReturnToSender])).toStrictEqual([
      FixAction.RequestInfo,
      FixAction.ReturnToSender,
    ])
  })
})
