import { describe, expect, it } from 'vitest'

import { detokenizeProposal } from '../../gateway/detokenizeProposal'
import { TokenNotAllowedError } from '../pseudonymErrors'
import { TOKEN_PATTERN } from '../tokenFormat'
import { buildTokenMap, FREE_TEXT_SCAN_MARGIN, MAX_FREE_TEXT_LENGTH, TRUNCATED_MARKER } from '../tokenMap'
import { tokenizeEvidence } from '../tokenizeEvidence'
import { makeBundle } from './evidenceBundleFixture'
import { compactFolded } from './identifierGenerators'
import { Confidence } from '../../../contract/gateway/confidence'
import { FixAction } from '../../../contract/cases/fixAction'
import type { Proposal } from '../../../contract/gateway/proposal'

const FRAGMENT_LENGTH = 6
const PERFORMANCE_LIMIT_MS = 200

function tokenizeMessage(text: string, overrides: Parameters<typeof makeBundle>[0] = {}): string {
  const bundle = makeBundle({ ...overrides, messages: [text] })
  return tokenizeEvidence(bundle, buildTokenMap(bundle)).customerMessages[0]?.text ?? ''
}

function leaksFragment(identifier: string, output: string): boolean {
  const left = compactFolded(output.replace(TOKEN_PATTERN, ''))
  const id = compactFolded(identifier)

  for (let i = 0; i + FRAGMENT_LENGTH <= id.length; i++) {
    if (left.includes(id.slice(i, i + FRAGMENT_LENGTH))) return true
  }

  return false
}

describe('separators between the characters of an IBAN or card number', () => {
  it.each([
    'GB29 - NWBK - 6016 - 1331 - 9268 - 19',
    'GB29, NWBK, 6016, 1331, 9268, 19',
    'GB29 / NWBK / 6016 1331 9268 19',
    'GB29_NWBK_60161331926819',
    'GB29‑NWBK‑6016‑1331‑9268‑19',
    'GB29‒NWBK—6016−1331–9268―19',
    '4111 - 1111 - 1111 - 1111',
    '4111/1111/1111/1111',
    '4111_1111_1111_1111',
    '4111‑1111‑1111‑1111',
    '٤١١١ 1111 1111 1111',
    'DE8937040044053201300',
    'DE89 3704 0044 0532 01',
    'XX12 3456 7890 1234 5678',
  ])('redacts %s without leaving a fragment', (identifier) => {
    const output = tokenizeMessage(`before ${identifier} after`)

    expect(output).toMatch(/^before \[[A-Z]+:[a-z#0-9]+\] after$/)
    expect(leaksFragment(identifier, output)).toBe(false)
  })

  it('redacts a prefixed typo of an IBAN as a whole run', () => {
    const output = tokenizeMessage('xGB29NWBK60161331926819 end')
    expect(output).toBe('[ID:redacted] end')
  })
})

describe('wallets of other chains and long identifiers', () => {
  it.each([
    'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq',
    'TJRabPrwbZy45sbavfcjKQRsXZjaWxsdoc',
    'xTJRabPrwbZy45sbavfcjKQRsXZjaWxsdoc',
    '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2',
    '0x52908400098527886E0F7030069857D2E4169EE7abc',
    '52908400098527886E0F7030069857D2E4169EE7',
    '0x52908400098527886E0F7030069857D2E4169EE7',
    'cosmos1syavy2npfyt9tcncdtsdzf7kny9lh777pahuux',
  ])('redacts %s whole', (identifier) => {
    const output = tokenizeMessage(`send to ${identifier} now`)

    expect(output).toMatch(/^send to \[[A-Z]+:[a-z#0-9]+\] now$/)
    expect(leaksFragment(identifier, output)).toBe(false)
  })

  it('keeps ordinary long words', () => {
    expect(tokenizeMessage('internationalization of payments')).toBe('internationalization of payments')
  })
})

describe('emails and names', () => {
  it.each([
    ["o'brien@example.com", '[EMAIL:message#1]'],
    ['first+tag@sub.example.co.uk', '[EMAIL:message#1]'],
  ])('redacts the email %s', (email, token) => {
    expect(tokenizeMessage(`mail ${email} please`)).toBe(`mail ${token} please`)
  })

  it.each([
    ['Mueller', 'Müller'],
    ['Muller', 'Müller'],
    ['Müller', 'Müller'],
    ['Mueller', 'Mueller'],
    ["O'Brien", "O'Brien"],
    ['O’Brien', "O'Brien"],
    ["Brien's", "O'Brien"],
    ['Mullers', 'Müller'],
  ])('redacts %s for the debtor %s', (written, debtorName) => {
    const output = tokenizeMessage(`from ${written} today`, {
      debtor: { name: `Hans ${debtorName}`, account: 'ACC-1' },
    })

    expect(output).toMatch(/^from \[NAME:debtor\](?:'s)? today$/)
  })
})

describe('size and speed', () => {
  const HUGE = 100_000

  it.each([
    ['a'.repeat(HUGE)],
    ['1.'.repeat(HUGE / 2)],
    ['0x'.repeat(HUGE / 2)],
    ['a@'.repeat(HUGE / 2)],
    ['DE89 '.repeat(HUGE / 5)],
    ['1 '.repeat(HUGE / 2)],
  ])('tokenizes a hostile text in under the limit', (text) => {
    const started = performance.now()

    tokenizeMessage(text)
    expect(performance.now() - started).toBeLessThan(PERFORMANCE_LIMIT_MS)
  })

  it('cuts text beyond the limit and marks the cut', () => {
    const output = tokenizeMessage(`${'x '.repeat(MAX_FREE_TEXT_LENGTH)}GB82WEST12345698765432`)

    expect(output.endsWith(TRUNCATED_MARKER)).toBe(true)
    expect(output).not.toContain('GB82')
  })
})

describe('tokenizeEvidence pass-through', () => {
  it('keeps failureReasonCode and settledAt', () => {
    const base = makeBundle()

    const bundle = {
      ...base,
      failureReasonCode: 'AC04' as const,
      payment: { ...base.payment, settledAt: '2026-01-01T10:06:00.000Z' },
      priorPayments: [{ ...base.payment, settledAt: '2025-12-01T10:06:00.000Z' }],
    }

    const result = tokenizeEvidence(bundle, buildTokenMap(bundle))

    expect(result.failureReasonCode).toBe('AC04')
    expect(result.payment.settledAt).toBe('2026-01-01T10:06:00.000Z')
    expect(result.priorPayments[0]?.settledAt).toBe('2025-12-01T10:06:00.000Z')
  })
})

describe('detokenizeProposal parameter names', () => {
  it.each(['constructor', '__proto__', 'toString'])('treats %s like any other free parameter', (name) => {
    const params = JSON.parse(`{"${name}": "[NAME:debtor]"}`) as Record<string, string>

    const proposal = {
      action: FixAction.Escalate,
      params,
      confidence: Confidence.Low,
      reasoning: 'r',
      evidenceRefs: [],
    } as unknown as Proposal

    expect(() => detokenizeProposal(proposal, buildTokenMap(makeBundle()))).toThrow(TokenNotAllowedError)
  })
})

describe('identifiers written in groups', () => {
  it.each([
    'bc1qar 0srrr7 xfkvy5 l643ly dnw9re 59gtzz wf5mdq',
    'TJRabPrw-bZy45sba-vfcjKQRs-XZjaWxsd-oc',
    '1BvBMS EYstWe tqTFn5 Au4m4G Fg7xJa NVN2',
    '1BvBMSEYstWetqTFn5Au\n4m4GFg7xJaNVN2',
    '0x5290 840009 852788 6E0F70 300698 57D2E4 169EE7',
    'cosmos 1x3z2v epjd7f ncxjrk 0lehq7 xdqe3n 6dz',
  ])('redacts %s whole', (identifier) => {
    const output = tokenizeMessage(`send to ${identifier} now`)

    expect(output).toMatch(/^send to \[[A-Z]+:[a-z#0-9]+\] now$/)
    expect(leaksFragment(identifier, output)).toBe(false)
  })

  it('keeps ordinary sentences', () => {
    const text = 'please pay the invoice for 250 euro by friday, thanks a lot'
    expect(tokenizeMessage(text)).toBe(text)
  })
})

describe('short IBANs stuck to a character and digit lookalikes', () => {
  it.each(['xNL91ABNA0417164300', '1NL91ABNA0417164300', 'NL9lABNA04l7l64300', 'NL9IABNA04I7I64300'])(
    'redacts %s',
    (identifier) => {
      const output = tokenizeMessage(`pay ${identifier} now`)
      expect(leaksFragment(identifier.slice(1), output)).toBe(false)
    },
  )
})

describe('the cut at the text limit', () => {
  const identifiers: readonly (readonly [string, string])[] = [
    ['IBAN', 'GB29 NWBK 6016 1331 9268 19'],
    ['card', '4111 1111 1111 1111'],
    ['email', 'john.smith@example.com'],
    ['EVM wallet', '0x52908400098527886E0F7030069857D2E4169EE7'],
    ['bc1 wallet', 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'],
    ['name', 'Anna Schmidt'],
  ]

  const offsets = [5, 10, 20, 1]

  it.each(identifiers.flatMap(([name, id]) => offsets.map((offset) => [name, id, offset] as const)))(
    'leaves no part of the %s %s when the cut is %d characters before its end',
    (_name, identifier, offset) => {
      const padding = 'x '.repeat(MAX_FREE_TEXT_LENGTH)
      const start = MAX_FREE_TEXT_LENGTH - identifier.length + offset
      const text = `${padding.slice(0, start)}${identifier} and more text`
      const output = tokenizeMessage(text)

      expect(output.endsWith(TRUNCATED_MARKER)).toBe(true)
      expect(leaksFragment(identifier, output.replace(/x /g, ''))).toBe(false)
    },
  )

  it('scans past the limit but never passes the excess on', () => {
    const text = `${' '.repeat(MAX_FREE_TEXT_LENGTH + FREE_TEXT_SCAN_MARGIN)}GB82WEST12345698765432`
    expect(tokenizeMessage(text)).not.toContain('GB82')
  })
})
