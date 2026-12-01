import { BECH32_PREFIX_LIST } from './walletAddress'
import { findAll, GAP } from './spanSearch'
import { entryKey } from './tokenFormat'
import { TokenKind } from './tokenKind'
import { DIGIT } from './characterPatterns'

import type { FoldedSpan } from './spanSearch'

/** Safety net: a long run of letters and digits with at least one digit is an identifier of some kind. */
const LONG_IDENTIFIER_MIN = 20
/** A second group after a separator belongs to a long identifier when it is this long and holds a digit. */
const LONG_IDENTIFIER_TAIL_MIN = 8
/** How far after a long run the continuation is looked for. */
const LONG_IDENTIFIER_TAIL_SCAN = 64
const LONG_IDENTIFIER = new RegExp(`(?<![a-z0-9])[a-z0-9]{${LONG_IDENTIFIER_MIN},}`, 'g')
const LONG_IDENTIFIER_TAIL = new RegExp(
  `^${GAP}(?=[a-z0-9]{${LONG_IDENTIFIER_TAIL_MIN},}(?![a-z0-9]))(?=[a-z0-9]*\\d)[a-z0-9]+`,
  'u',
)

/** Wallets written in groups of equal size (`bc1qar 0srrr7 ...`): size range of a group and its smallest total. */
const GROUP_MIN_LENGTH = 4
const GROUP_MAX_LENGTH = 12
/** A run may start with a group without digits only when it is too long to be a common word. */
const WORDLIKE_GROUP_MAX = 6
const TAIL_WITHOUT_DIGIT_MAX = 2
const GROUPED_IDENTIFIER_MIN = 20
const GROUPED_RUN_MIN_GROUPS = 3
const ALNUM_GROUP = /[a-z0-9]+/g
const GROUP_GAP = /^[^\p{L}\p{N}]{1,3}$/u

/** A long run with a digit that no other detector covers, with the next group when it looks like its continuation. */
export function findLongIdentifiers(folded: string, specific: readonly FoldedSpan[]): readonly FoldedSpan[] {
  return findAll(folded, LONG_IDENTIFIER, TokenKind.Identifier)
    .filter((span) => DIGIT.test(folded.slice(span.start, span.end)))
    .filter((span) => !specific.some((other) => other.start <= span.start && other.end >= span.end))
    .map((span) => {
      const tail = LONG_IDENTIFIER_TAIL.exec(folded.slice(span.end, span.end + LONG_IDENTIFIER_TAIL_SCAN))
      return tail ? { ...span, end: span.end + tail[0].length } : span
    })
}

interface Group {
  readonly start: number
  readonly end: number
}

/**
 * Finds a run of alphanumeric groups that are all the same size (the last may be shorter) with a digit and at
 * least 20 characters together: an address written in groups, separated by up to three non-alphanumeric characters.
 */
export function findGroupedIdentifiers(folded: string): readonly FoldedSpan[] {
  const groups: readonly Group[] = [...folded.matchAll(ALNUM_GROUP)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
  }))

  const spans: FoldedSpan[] = []
  let i = 0

  while (i < groups.length) {
    const run = equalSizeRun(folded, groups, i)
    const first = groups[i]
    const last = groups[run.last]

    if (first && last && run.count >= GROUPED_RUN_MIN_GROUPS && run.chars >= GROUPED_IDENTIFIER_MIN) {
      const text = folded.slice(first.start, last.end)

      if (DIGIT.test(text))
        spans.push({
          start: first.start,
          end: last.end,
          kind: TokenKind.Identifier,
          key: entryKey(TokenKind.Identifier, text),
        })
    }

    i = run.next
  }

  return spans
}

interface EqualSizeRun {
  readonly last: number
  readonly next: number
  readonly count: number
  readonly chars: number
}

function equalSizeRun(folded: string, groups: readonly Group[], from: number): EqualSizeRun {
  const size = lengthOf(groups, from)
  const first = groups[from]
  const text = folded.slice(first?.start, first?.end)
  const wordlike = size <= WORDLIKE_GROUP_MAX && !DIGIT.test(text) && !BECH32_PREFIX_LIST.includes(text)

  if (size < GROUP_MIN_LENGTH || size > GROUP_MAX_LENGTH || wordlike)
    return { last: from, next: from + 1, count: 0, chars: 0 }

  let last = from

  while (isNextInGap(folded, groups, last) && lengthOf(groups, last + 1) === size) last++

  const next = last + 1
  const tailFits = isNextInGap(folded, groups, last) && isRunTail(folded, groups[next], size)
  const end = tailFits ? next : last
  const chars = groups.slice(from, end + 1).reduce((sum, g) => sum + g.end - g.start, 0)

  return { last: end, next: end + 1, count: end - from + 1, chars }
}

/** The last group of an address is shorter than the others. Without a digit it must be tiny, or it is a word. */
function isRunTail(folded: string, group: Group | undefined, size: number): boolean {
  if (!group) return false

  const length = group.end - group.start

  return length < size && (length <= TAIL_WITHOUT_DIGIT_MAX || DIGIT.test(folded.slice(group.start, group.end)))
}

function lengthOf(groups: readonly Group[], index: number): number {
  const group = groups[index]
  return group ? group.end - group.start : 0
}

function isNextInGap(folded: string, groups: readonly Group[], index: number): boolean {
  const here = groups[index]
  const next = groups[index + 1]

  return here !== undefined && next !== undefined && GROUP_GAP.test(folded.slice(here.end, next.start))
}
