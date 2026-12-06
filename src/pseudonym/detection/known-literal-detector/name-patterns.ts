import { foldText } from '../text-folding/text-folding'

/** A run is two or more consecutive words of a name. */
const MIN_RUN_WORDS = 2

/** Runs of characters that are neither letters nor digits, which separate the words of a name. */
const WORD_SEPARATORS = /[^\p{L}\p{N}]+/u

const UMLAUT_A = /ä/g

const UMLAUT_O = /ö/g

const UMLAUT_U = /ü/g

/** An umlaut written out as a vowel plus `e` (`ue`), captured without the `e`. */
const SPELLED_OUT_UMLAUT = /([aou])e/g

/** Characters with a meaning in a regular expression, escaped to match literally. */
const REGEXP_SPECIAL_CHARACTERS = /[.*+?^${}()|[\]\\]/g

/** Words of a known name shorter than this are not matched alone, so common short words are not redacted. */
const NAME_WORD_MIN_LENGTH = 3

const LETTER_BEFORE = '(?<!\\p{L})'

const LETTER_AFTER = '(?!\\p{L})'

const NAME_WORD_SEPARATOR = "[\\s.,'\\-]*"

/** A name followed by `s` is a genitive (`Annas`, `Anna's`). */
const NAME_GENITIVE = 's?'

function nameWords(folded: string): readonly string[] {
  return folded.split(WORD_SEPARATORS).filter((word) => word !== '')
}

function spellOutUmlauts(name: string): string {
  return name.toLowerCase().replace(UMLAUT_A, 'ae').replace(UMLAUT_O, 'oe').replace(UMLAUT_U, 'ue')
}

function escapeRegExp(text: string): string {
  return text.replace(REGEXP_SPECIAL_CHARACTERS, '\\$&')
}

/** A name matches with an umlaut written as `ue` or as plain `u`, so `Müller`, `Mueller` and `Muller` are one name. */
function wordVariants(word: string, spelledOut: string): string {
  const collapsed = word.replace(SPELLED_OUT_UMLAUT, '$1')
  return `(?:${[...new Set([word, collapsed, spelledOut])].map(escapeRegExp).join('|')})`
}

/** Every run of two or more consecutive words, so a name is found without its first or last part. */
function wordRuns(variants: readonly string[]): readonly string[] {
  const runs: string[] = []

  for (let start = 0; start < variants.length; start++) {
    for (let end = start + MIN_RUN_WORDS; end <= variants.length; end++) {
      runs.push(variants.slice(start, end).join(NAME_WORD_SEPARATOR))
    }
  }

  return variants.length === 1 ? variants : runs
}

/** The whole name (any separators, or none) and each word of it that is long enough. */
export function namePatterns(name: string): readonly RegExp[] {
  const words = nameWords(foldText(name).folded)

  if (words.length === 0) return []

  const spelledOut = nameWords(foldText(spellOutUmlauts(name)).folded)
  const variants = words.map((word, i) => wordVariants(word, spelledOut[i] ?? word))
  const single = variants.filter((_variant, i) => (words[i] ?? '').length >= NAME_WORD_MIN_LENGTH)

  return [...wordRuns(variants), ...single].map(
    (source) => new RegExp(`${LETTER_BEFORE}${source}${NAME_GENITIVE}${LETTER_AFTER}`, 'gu'),
  )
}
