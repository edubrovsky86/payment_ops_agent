/** Public API of `src/auth`: what other modules may import. Everything else in the module is internal. */

export { pageGuard, requireRole, requireSession, sessionMiddleware } from './auth-middleware'
export type { AuthConfig } from './session-cookie'
export { createSessionRouter } from './session-router'
