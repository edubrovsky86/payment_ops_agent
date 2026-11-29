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

function foldChar(char: string): string {
  const base = char
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .toLowerCase()
  return [...base].map((c) => LATIN_FOLDS[c] ?? CONFUSABLE_FOLDS[c] ?? c).join('')
}
