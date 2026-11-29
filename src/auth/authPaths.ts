/** Page that shows the mock login. Pages without a session redirect here. */
export const LOGIN_PATH = '/login'

/** Path prefix of the JSON API. */
export const API_PATH_PREFIX = '/api'

/** Path prefix of Next.js build assets. */
export const NEXT_ASSET_PREFIX = '/_next/'

/** Static files Next serves from the site root that need no session. */
export const PUBLIC_STATIC_PATHS: readonly string[] = ['/favicon.ico']
