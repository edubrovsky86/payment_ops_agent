import type { RequestHandler } from 'express'

/** One year, the usual HSTS lifetime. */
const HSTS_MAX_AGE_SECONDS = 31_536_000

/**
 * The headers added to every response. The Content-Security-Policy only forbids framing: it has no `script-src`,
 * because the Next.js pages need inline scripts.
 */
const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
}

/**
 * Sets the basic security headers on every response, API and pages alike.
 * @param options - `hsts` also sends `Strict-Transport-Security` (only when the app is served over HTTPS)
 */
export function securityHeaders(options: { readonly hsts: boolean }): RequestHandler {
  return (_req, res, next) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value)
    if (options.hsts) res.setHeader('Strict-Transport-Security', `max-age=${HSTS_MAX_AGE_SECONDS}`)
    next()
  }
}
