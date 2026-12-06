/** Path prefix of the JSON API. */
const API_PATH_PREFIX = '/api'

/** Path prefix of Next.js build assets. */
const NEXT_ASSET_PREFIX = '/_next/'

/** Static files Next serves from the site root that need no session. */
const PUBLIC_STATIC_PATHS: readonly string[] = ['/favicon.ico']

export function isApiPath(requestPath: string): boolean {
  return requestPath === API_PATH_PREFIX || requestPath.startsWith(`${API_PATH_PREFIX}/`)
}

export function isStaticPath(requestPath: string): boolean {
  return requestPath.startsWith(NEXT_ASSET_PREFIX) || PUBLIC_STATIC_PATHS.includes(requestPath)
}
