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

export function foldSimpleChar(char: string): string {
  if (UNICODE_DASHES.test(char)) return '-'
  if (UNICODE_APOSTROPHES.test(char)) return "'"

  return LATIN_FOLDS[char] ?? CONFUSABLE_FOLDS[char] ?? DIGIT_LOOKALIKES[char] ?? char
}
