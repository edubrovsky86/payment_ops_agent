import fc from 'fast-check'

import { foldValue } from '../detection/text-folding/text-folding'

const NAME_ALPHABET = [...'qxzjvwéöñ']
const SEPARATORS = [' ', '  ', '\u00a0', '.', '-', ' - ', ', ', '/', '_', '\u2011']
const CASES: readonly ((text: string) => string)[] = [(t) => t, (t) => t.toLowerCase(), (t) => t.toUpperCase()]
const IBAN_ALPHABET = [...'0123456789ABCDEFGHJKLMNPQRSTUVWXYZ']

/** A word that cannot occur in the filler text of the tests, with accents. */
export const nameWord = fc
  .array(fc.constantFrom(...NAME_ALPHABET), { minLength: 4, maxLength: 9 })
  .map((chars) => chars.join(''))

export const personName = fc.tuple(nameWord, nameWord).map(([first, last]) => ({ first, last }))

/** The ways a name is written: full, reversed, hyphenated, joined, a single word, any case. */
export function nameForms(name: { readonly first: string; readonly last: string }): fc.Arbitrary<string> {
  const title = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1)

  return fc.tuple(fc.constantFrom(...CASES), fc.nat(5)).map(([change, form]) => {
    const first = title(name.first)
    const last = title(name.last)
    const forms = [`${first} ${last}`, `${last}, ${first}`, `${first}-${last}`, `${first}${last}`, first, last]

    return change(forms[form] ?? first)
  })
}

function checkDigits(country: string, bban: string): string {
  const letters = (s: string): string => [...s].map((c) => (/\d/.test(c) ? c : String(c.charCodeAt(0) - 55))).join('')
  const remainder = BigInt(letters(`${bban}${country}00`)) % 97n

  return String(98n - remainder).padStart(2, '0')
}

/** A valid IBAN of a country with a known length, compact and upper case. */
export const iban = fc
  .constantFrom(['DE', 18], ['FR', 23], ['GB', 18], ['NL', 14] as const)
  .chain(([country, length]) =>
    fc.array(fc.constantFrom(...IBAN_ALPHABET), { minLength: length, maxLength: length }).map((chars) => {
      const bban = chars.join('')
      return `${country}${checkDigits(country, bban)}${bban}`
    }),
  )

function group(text: string, size: number, separator: string): string {
  return (text.match(new RegExp(`.{1,${size}}`, 'g')) ?? [text]).join(separator)
}

/** The ways an IBAN is written: compact, grouped with different separators, lower case. */
export function ibanForms(compact: string): fc.Arbitrary<string> {
  return fc
    .tuple(fc.constantFrom(...SEPARATORS, ''), fc.constantFrom(...CASES))
    .map(([sep, change]) => change(group(compact, 4, sep)))
}

const luhnDigit = (body: string): string => {
  let sum = 0

  for (let i = body.length - 1, double = true; i >= 0; i--, double = !double) {
    let d = Number(body[i])

    if (double) d = d > 4 ? d * 2 - 9 : d * 2
    sum += d
  }

  return String((10 - (sum % 10)) % 10)
}

/** A Luhn-valid 16-digit card number. */
export const cardNumber = fc.stringMatching(/^4[0-9]{14}$/).map((body) => body + luhnDigit(body))

/** A 16-digit number that fails the Luhn check. */
export const nonLuhnNumber = cardNumber.map((n) => n.slice(0, 15) + String((Number(n[15]) + 1) % 10))

export function cardForms(digits: string): fc.Arbitrary<string> {
  return fc.constantFrom(...SEPARATORS, '').map((sep) => group(digits, 4, sep))
}

/** An EVM wallet address with a `0x` or `0X` prefix and mixed hex case. */
export const walletAddress = fc
  .tuple(fc.stringMatching(/^[0-9a-fA-F]{40}$/), fc.constantFrom('0x', '0X'))
  .map(([hex, prefix]) => `${prefix}${hex}`)

export const emailAddress = fc
  .tuple(nameWord, nameWord, fc.constantFrom(...CASES))
  .map(([a, b, change]) => change(`${a}.${b}@${b}.example`))

/** Letters and digits only, folded: what is left of text once spelling tricks are gone. */
export function compactFolded(text: string): string {
  return foldValue(text).replace(/[^\p{L}\p{N}]/gu, '')
}
