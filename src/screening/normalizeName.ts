const COMBINING_MARKS = /\p{M}/gu
const NON_ALPHANUMERIC = /[^\p{L}\p{N}]+/gu
const TOKEN_SEPARATOR = ' '

/** Legal-form words that say nothing about who a company is. Compared after lowercasing and accent removal. */
export const LEGAL_SUFFIXES: ReadonlySet<string> = new Set([
  'ltd',
  'limited',
  'llc',
  'llp',
  'plc',
  'inc',
  'incorporated',
  'corp',
  'corporation',
  'co',
  'company',
  'gmbh',
  'ag',
  'sa',
  'srl',
  'bv',
  'nv',
  'oy',
  'ab',
  'as',
  'jsc',
  'ooo',
  'oao',
  'zao',
  'pjsc',
  'fze',
  'fzco',
])

function tokenize(name: string): string[] {
  return name
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(NON_ALPHANUMERIC, TOKEN_SEPARATOR)
    .split(TOKEN_SEPARATOR)
    .filter((token) => token.length > 0)
}

/**
 * Normalizes a name for comparison: lowercase, accents and punctuation removed, whitespace collapsed
 * and legal suffixes such as "Ltd" dropped. A name that is only a legal suffix keeps it.
 */
export function normalizeName(name: string): string {
  const tokens = tokenize(name)
  const significant = tokens.filter((token) => !LEGAL_SUFFIXES.has(token))

  return (significant.length > 0 ? significant : tokens).join(TOKEN_SEPARATOR)
}

/** Reorders the words of a normalized name alphabetically, so "petrov ivan" equals "ivan petrov". */
export function sortTokens(normalizedName: string): string {
  return normalizedName.split(TOKEN_SEPARATOR).sort().join(TOKEN_SEPARATOR)
}
