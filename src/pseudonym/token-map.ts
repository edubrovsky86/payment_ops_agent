import { detectSpans } from './detection/detect-spans'
import { entryKey, formatToken, neutralizeTokens, TOKEN_PATTERN, TokenKind } from './token-format'
import { UnknownTokenError, TokenNotAllowedError } from './token-map.errors'

import type { KnownLiteral } from './detection/known-literal-detector/known-literal-detector'

/** Longest free text handled per field. The rest is cut off, never passed on, and the cut is marked. */
export const MAX_FREE_TEXT_LENGTH = 10_000

/** Extra text scanned past the limit, longer than any identifier, so a cut never falls inside one. */
export const FREE_TEXT_SCAN_MARGIN = 512

export const TRUNCATED_MARKER = '[TRUNCATED]'

/** Label of a detected value that has no entry in the token map (for example in a tool result). */
const REDACTED_LABEL = 'redacted'

/** One token and the real value it stands for. */
export interface TokenEntry {
  readonly token: string
  readonly kind: TokenKind
  readonly value: string
}

/**
 * Keeps the text that is scanned: the limit plus a margin, so an identifier that crosses the limit is still seen
 * whole. The caller cuts at the limit after tokenizing. Text that looks like a token is defused.
 */
export function prepareFreeText(text: string): string {
  return neutralizeTokens(text.slice(0, MAX_FREE_TEXT_LENGTH + FREE_TEXT_SCAN_MARGIN))
}

/** Names and accounts of the case are searched for literally in free text, besides the generic detectors. */
export function isKnownKind(kind: TokenKind): boolean {
  return kind === TokenKind.Name || kind === TokenKind.Iban || kind === TokenKind.Wallet || kind === TokenKind.Account
}

/**
 * The tokens of one case. Built from the evidence bundle by `buildTokenMap`, never stored: the agent tools and
 * the gateway rebuild it from the same bundle.
 */
export class TokenMap {
  constructor(entries: readonly TokenEntry[]) {
    this._entries = entries

    for (const entry of entries) {
      this._byToken.set(entry.token, entry)
      this._byKey.set(entryKey(entry.kind, entry.value), entry)
    }
  }

  /**
   * Looks up the real value of a token, for agent tools that run on real values server-side.
   * @param token - a token such as `[IBAN:creditor]`
   * @returns the real value
   * @throws UnknownTokenError when the token is not in the map
   */
  public resolve(token: string): string {
    return this._entryOf(token).value
  }

  /**
   * Tells what kind of value a token stands for.
   * @param token - a token such as `[IBAN:creditor]`
   * @returns its kind
   * @throws UnknownTokenError when the token is not in the map
   */
  public kindOf(token: string): TokenKind {
    return this._entryOf(token).kind
  }

  /**
   * Replaces every token in a text with its real value.
   * @param text - text that may hold tokens
   * @param allowed - the kinds of token the text may hold (default: all)
   * @returns the text with real values
   * @throws UnknownTokenError when a token is not in the map
   * @throws TokenNotAllowedError when a token is of a kind that is not allowed
   */
  public detokenizeText(text: string, allowed: readonly TokenKind[] = Object.values(TokenKind)): string {
    return text.replace(TOKEN_PATTERN, (token) => {
      const entry = this._entryOf(token)

      if (!allowed.includes(entry.kind)) throw new TokenNotAllowedError(token)

      return entry.value
    })
  }

  /**
   * Replaces personal data in free text with tokens. Values the case does not know become `[KIND:redacted]`.
   * @param text - free text or a tool result
   * @returns the tokenized text
   */
  public tokenizeText(text: string): string {
    const safe = prepareFreeText(text)
    let result = ''
    let cursor = 0

    for (const span of detectSpans(safe, this._knownLiterals())) {
      if (span.start >= MAX_FREE_TEXT_LENGTH) break
      result += safe.slice(cursor, span.start) + this._tokenForKey(span.key, span.kind)
      cursor = span.end
    }

    const tail = cursor < MAX_FREE_TEXT_LENGTH ? safe.slice(cursor, MAX_FREE_TEXT_LENGTH) : ''

    return result + tail + (text.length > MAX_FREE_TEXT_LENGTH ? TRUNCATED_MARKER : '')
  }

  /**
   * Returns the token of a value taken from a structured field.
   * @param kind - what the value is
   * @param value - the value as stored
   * @returns its token, or `[KIND:redacted]` when the case does not know it
   */
  public tokenFor(kind: TokenKind, value: string): string {
    return this._byKey.get(entryKey(kind, value))?.token ?? formatToken(kind, REDACTED_LABEL)
  }

  /**
   * Lists the entries, for tests and debugging only. Never send the values anywhere.
   * @returns every token with its value
   */
  public entries(): readonly TokenEntry[] {
    return this._entries
  }

  private _entryOf(token: string): TokenEntry {
    const entry = this._byToken.get(token)

    if (!entry) throw new UnknownTokenError(token)

    return entry
  }

  private _tokenForKey(key: string, kind: TokenKind): string {
    return this._byKey.get(key)?.token ?? formatToken(kind, REDACTED_LABEL)
  }

  private _knownLiterals(): readonly KnownLiteral[] {
    return this._entries.filter((e) => isKnownKind(e.kind))
  }

  private readonly _entries: readonly TokenEntry[]
  private readonly _byToken = new Map<string, TokenEntry>()
  private readonly _byKey = new Map<string, TokenEntry>()
}
