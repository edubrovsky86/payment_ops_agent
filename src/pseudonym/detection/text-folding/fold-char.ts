import { foldSimpleChar } from './fold-simple-char'

const ASCII_DIGIT = /[0-9]/u

const DECIMAL_DIGIT = /\p{Nd}/u

/** Combining marks (accents after NFKD) and invisible format characters. */
const MARKS_AND_FORMAT_CHARACTERS = /[\p{M}\p{Cf}]/gu

const DIGITS_PER_BLOCK = 10

/** Decimal digits of every script sit in blocks of ten that start at zero, so the offset in the run is the value. */
function asciiDigit(char: string): string {
  const codePoint = char.codePointAt(0) ?? 0
  let zero = codePoint

  while (DECIMAL_DIGIT.test(String.fromCodePoint(zero - 1))) zero--

  return String((codePoint - zero) % DIGITS_PER_BLOCK)
}

export function foldChar(char: string): string {
  if (DECIMAL_DIGIT.test(char) && !ASCII_DIGIT.test(char)) return asciiDigit(char)

  const base = char.normalize('NFKD').replace(MARKS_AND_FORMAT_CHARACTERS, '').toLowerCase()

  return [...base].map(foldSimpleChar).join('')
}
