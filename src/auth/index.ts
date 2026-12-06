/** Public API of `src/auth`: what other modules may import. Everything else in the module is internal. */

export { pageGuard, requireRole, requireSession, sessionMiddleware } from './authMiddleware'
export type { AuthConfig } from './sessionCookie'
export { createSessionRouter } from './sessionRouter'
