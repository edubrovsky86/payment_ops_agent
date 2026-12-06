/** Public API of `src/auth`: what other modules may import. Everything else in the module is internal. */

export { pageGuard } from './auth-middleware/pageGuard'
export { requireRole, requireSession } from './auth-middleware/authMiddleware'
export { sessionMiddleware } from './auth-middleware/sessionMiddleware'
export type { AuthConfig } from './sessionCookie'
export { createSessionRouter } from './session.routes'
