import { createHmac, timingSafeEqual } from 'node:crypto'

import { sessionSchema } from '../../contract/auth/session.types'

import type { Session } from '../../contract/auth/session.types'

/** What the auth module needs from the outside. */
export interface AuthConfig {
  /** Key for the HMAC signature (`SESSION_SECRET`). */
  readonly sessionSecret: string
  /** Send the cookie over HTTPS only. True in production. */
  readonly secureCookie: boolean
}

/** Name of the cookie that carries the signed session. */
export const SESSION_COOKIE_NAME = 'session'

/** Separates the payload from the signature inside the cookie value. */
const COOKIE_PART_SEPARATOR = '.'
/** A cookie value is `payload.signature`. */
const COOKIE_PART_COUNT = 2

/** A demo session lasts a working day. */
export const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000

const ENCODING = 'base64url'
const HMAC_ALGORITHM = 'sha256'

function sign(payload: string, secret: string): string {
  return createHmac(HMAC_ALGORITHM, secret).update(payload).digest(ENCODING)
}

/** Serializes a session as `payload.signature`, both base64url, signed with HMAC-SHA256. */
export function signSession(session: Session, secret: string): string {
  const payload = Buffer.from(JSON.stringify(session)).toString(ENCODING)

  return `${payload}${COOKIE_PART_SEPARATOR}${sign(payload, secret)}`
}

function signaturesMatch(received: string, expected: string): boolean {
  const receivedBytes = Buffer.from(received)
  const expectedBytes = Buffer.from(expected)

  return receivedBytes.length === expectedBytes.length && timingSafeEqual(receivedBytes, expectedBytes)
}

function parsePayload(payload: string): Session | undefined {
  try {
    const parsed = sessionSchema.safeParse(JSON.parse(Buffer.from(payload, ENCODING).toString('utf8')))

    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

/**
 * Checks the signature in constant time and parses the payload.
 * @returns the session, or `undefined` when the value is malformed, tampered with or signed with another secret
 */
export function verifySession(value: string, secret: string): Session | undefined {
  const parts = value.split(COOKIE_PART_SEPARATOR)
  const [payload, signature] = parts

  if (parts.length !== COOKIE_PART_COUNT || payload === undefined || signature === undefined) return undefined
  if (!signaturesMatch(signature, sign(payload, secret))) return undefined

  return parsePayload(payload)
}
