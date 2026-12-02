/** Jaro similarity below which the Winkler prefix bonus is not applied (the usual Winkler cut-off). */
const WINKLER_BOOST_THRESHOLD = 0.7

/** Weight of each shared prefix character in the Winkler bonus (standard value, must stay at or below 0.25). */
const WINKLER_PREFIX_SCALE = 0.1

/** Longest common prefix that earns a Winkler bonus (standard value). */
const WINKLER_MAX_PREFIX = 4

/** Jaro counts each out-of-order matched pair twice, once from each string. */
const HALF_TRANSPOSITIONS_PER_TRANSPOSITION = 2
/** Jaro similarity is the mean of three ratios. */
const JARO_TERMS = 3
/** Characters match only within half the longer string's length (minus one) of each other. */
const MATCH_WINDOW_DIVISOR = 2

/** Similarity of two identical strings, and the score of an exact wallet address match. */
export const EXACT_MATCH_SCORE = 1

function markMatches(a: string, b: string, flags: MatchFlags): number {
  const window = Math.max(0, Math.floor(Math.max(a.length, b.length) / MATCH_WINDOW_DIVISOR) - 1)
  let matches = 0

  for (let i = 0; i < a.length; i++) {
    const end = Math.min(i + window + 1, b.length)
    for (let j = Math.max(0, i - window); j < end; j++) {
      if (flags.b[j] === true || a[i] !== b[j]) continue

      flags.a[i] = true
      flags.b[j] = true
      matches++
      break
    }
  }

  return matches
}

function countHalfTranspositions(a: string, b: string, flags: MatchFlags): number {
  let count = 0
  let j = 0

  for (let i = 0; i < a.length; i++) {
    if (flags.a[i] !== true) continue

    while (flags.b[j] !== true) j++

    if (a[i] !== b[j]) count++

    j++
  }

  return count
}

function jaro(a: string, b: string): number {
  if (a === b) return EXACT_MATCH_SCORE

  if (a.length === 0 || b.length === 0) return 0

  const flags: MatchFlags = {
    a: new Array<boolean>(a.length).fill(false),
    b: new Array<boolean>(b.length).fill(false),
  }

  const matches = markMatches(a, b, flags)
  if (matches === 0) return 0

  const transpositions = countHalfTranspositions(a, b, flags) / HALF_TRANSPOSITIONS_PER_TRANSPOSITION

  return (matches / a.length + matches / b.length + (matches - transpositions) / matches) / JARO_TERMS
}

function commonPrefixLength(a: string, b: string): number {
  const limit = Math.min(WINKLER_MAX_PREFIX, a.length, b.length)
  let length = 0

  while (length < limit && a[length] === b[length]) length++

  return length
}

/** Jaro-Winkler similarity of two strings, from 0 (nothing in common) to 1 (identical). Symmetric. */
export function jaroWinkler(a: string, b: string): number {
  const jaroScore = jaro(a, b)
  if (jaroScore < WINKLER_BOOST_THRESHOLD) return jaroScore

  const prefix = commonPrefixLength(a, b)

  return jaroScore + prefix * WINKLER_PREFIX_SCALE * (1 - jaroScore)
}

/** Which characters of each string have been paired with a character of the other. */
interface MatchFlags {
  readonly a: boolean[]
  readonly b: boolean[]
}
