/** Latin letters that Unicode normalization does not decompose. */
const LATIN_FOLDS: Readonly<Record<string, string>> = {
  ß: 'ss',
  ø: 'o',
  đ: 'd',
  ł: 'l',
  æ: 'ae',
  œ: 'oe',
  ı: 'i',
}

/** Letters that stand in for digits in lookalike spellings of account numbers. */
const DIGIT_LOOKALIKES: Readonly<Record<string, string>> = {
  з: '3',
  ч: '4',
  б: '6',
}

const UNICODE_DASHES = /[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/u
const UNICODE_APOSTROPHES = /[\u2018\u2019\u02BC\u0060\u00B4]/u
const ASCII_DIGIT = /[0-9]/u
const DECIMAL_DIGIT = /\p{Nd}/u
/** Combining marks (accents after NFKD) and invisible format characters. */
const MARKS_AND_FORMAT_CHARACTERS = /[\p{M}\p{Cf}]/gu
const DIGITS_PER_BLOCK = 10

/** Cyrillic and Greek letters that look like Latin ones, so a lookalike spelling of a name still matches. */
const CONFUSABLE_FOLDS: Readonly<Record<string, string>> = {
  а: 'a',
  в: 'b',
  е: 'e',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'y',
  х: 'x',
  і: 'i',
  ј: 'j',
  ѕ: 's',
  ԁ: 'd',
  ο: 'o',
  α: 'a',
  ε: 'e',
  ι: 'i',
  κ: 'k',
  ν: 'v',
  ρ: 'p',
  υ: 'u',
  χ: 'x',
}

/** One digit. */
export const DIGIT = /\d/

/** One lowercase ASCII letter. */
export const LOWERCASE_LETTER = /[a-z]/

/** One lowercase ASCII letter or digit: a character of folded identifier text. */
export const ALPHANUMERIC = /[a-z0-9]/

/** One character that is not a lowercase ASCII letter or digit. */
export const NON_ALPHANUMERIC = /[^a-z0-9]/

/** Every character that is not a lowercase ASCII letter or digit, for `replace`. */
export const NON_ALPHANUMERIC_ALL = /[^a-z0-9]/g

/** Text in a form where spelling tricks no longer matter, with the position of every folded character. */
export interface FoldedText {
  readonly folded: string
  /** Start offset in the original text of the character that produced each folded character. */
  readonly starts: readonly number[]
  /** End offset (exclusive) in the original text of the character that produced each folded character. */
  readonly ends: readonly number[]
}

/** Decimal digits of every script sit in blocks of ten that start at zero, so the offset in the run is the value. */
function asciiDigit(char: string): string {
  const codePoint = char.codePointAt(0) ?? 0
  let zero = codePoint

  while (DECIMAL_DIGIT.test(String.fromCodePoint(zero - 1))) zero--

  return String((codePoint - zero) % DIGITS_PER_BLOCK)
}

function foldSimpleChar(char: string): string {
  if (UNICODE_DASHES.test(char)) return '-'
  if (UNICODE_APOSTROPHES.test(char)) return "'"

  return LATIN_FOLDS[char] ?? CONFUSABLE_FOLDS[char] ?? DIGIT_LOOKALIKES[char] ?? char
}

function foldChar(char: string): string {
  if (DECIMAL_DIGIT.test(char) && !ASCII_DIGIT.test(char)) return asciiDigit(char)

  const base = char.normalize('NFKD').replace(MARKS_AND_FORMAT_CHARACTERS, '').toLowerCase()

  return [...base].map(foldSimpleChar).join('')
}

/**
 * Folds text for matching: Unicode compatibility normalization (NBSP, full-width characters), accents and
 * invisible characters removed, lower case, and common Cyrillic and Greek lookalikes mapped to Latin.
 * @param text - the text as written
 * @returns the folded text and the original position of each folded character
 */
export function foldText(text: string): FoldedText {
  let folded = ''
  const starts: number[] = []
  const ends: number[] = []
  let offset = 0

  for (const char of text) {
    const next = offset + char.length

    for (const out of foldChar(char)) {
      folded += out
      starts.push(offset)
      ends.push(next)
    }

    offset = next
  }

  return { folded, starts, ends }
}

/**
 * Folds a single value, without positions.
 * @param value - the value as written
 * @returns the folded value
 */
export function foldValue(value: string): string {
  return foldText(value).folded
}
