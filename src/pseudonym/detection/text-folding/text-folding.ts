import { foldChar } from './fold-char'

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
