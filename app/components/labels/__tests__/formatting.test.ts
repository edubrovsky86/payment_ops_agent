import { describe, expect, it } from 'vitest'

import { formatAge, formatTimestamp } from '../format-time'
import { accountNumberGroups } from '../account-number'
import { accountDisplayName } from '../ledger-labels'
import { auditActorText, auditEventText } from '../case-labels'

const now = new Date('2026-03-02T10:15:00.000Z')

describe('formatAge', () => {
  it.each([
    ['2026-03-02T10:11:00.000Z', '4m'],
    ['2026-03-02T07:15:00.000Z', '3h'],
    ['2026-02-28T10:15:00.000Z', '2d'],
    ['2026-03-02T10:20:00.000Z', '0m'],
  ])('formats %s as %s', (createdAt, expected) => {
    expect(formatAge(createdAt, now)).toBe(expected)
  })
})

describe('formatTimestamp', () => {
  it('formats an ISO timestamp in UTC to the minute', () => {
    expect(formatTimestamp('2026-03-02T10:15:42.000Z')).toBe('2026-03-02 10:15 UTC')
  })
})

describe('accountNumberGroups', () => {
  it('prints an IBAN in groups of four', () => {
    expect(accountNumberGroups('FR1420041010050500013M02606')).toStrictEqual([
      'FR14',
      '2004',
      '1010',
      '0505',
      '0001',
      '3M02',
      '606',
    ])
  })

  it('leaves anything else whole', () => {
    expect(accountNumberGroups('0x52908400098527886E0F7030069857D2E4169EE7')).toStrictEqual([
      '0x52908400098527886E0F7030069857D2E4169EE7',
    ])
  })
})

describe('accountDisplayName', () => {
  const customer = { accountId: 'bluebird_sas_eur', holderName: 'Bluebird SAS' }

  it('names system accounts in words, the case customer by name, and any other account by its own name', () => {
    expect(accountDisplayName('suspense_sepa', 'suspense_sepa', customer)).toBe('SEPA suspense')
    expect(accountDisplayName('bluebird_sas_eur', 'bluebird_sas_eur', customer)).toBe('Bluebird SAS')
    expect(accountDisplayName('acc_123', 'Someone Else EUR', customer)).toBe('Someone Else EUR')
  })
})

describe('audit wording', () => {
  it('names the actor and the event in words', () => {
    expect(auditActorText('case-processor-54a49c13-74d3-4b07-a47c-5c37e6ddcb65')).toBe('Case processor')
    expect(auditActorText('rules')).toBe('Rules')
    expect(auditActorText('Rhea')).toBe('Rhea')
    expect(auditEventText('proposal_submitted')).toBe('Proposal submitted')
  })
})
