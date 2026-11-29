/** Name of the cookie that carries the signed session. */
export const SESSION_COOKIE_NAME = 'session'

/** Page that shows the mock login. Pages without a session redirect here. */
export const LOGIN_PATH = '/login'

/** Path prefix of the JSON API. */
export const API_PATH_PREFIX = '/api'

/** Path prefix of Next.js build assets. */
export const NEXT_ASSET_PREFIX = '/_next/'

/** Separates the payload from the signature inside the cookie value. */
export const COOKIE_PART_SEPARATOR = '.'

/** A demo session lasts a working day. */
export const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000

/** Static files Next serves from the site root that need no session. */
export const PUBLIC_STATIC_PATHS: readonly string[] = ['/favicon.ico']
