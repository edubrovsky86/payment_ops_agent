/** Public API of `src/auth`: what other modules may import. Everything else in the module is internal. */

export { pageGuard } from './authMiddleware/pageGuard'
export { requireRole, requireSession } from './authMiddleware/authMiddleware'
export { sessionMiddleware } from './authMiddleware/sessionMiddleware'
export type { AuthConfig } from './sessionCookie'
export { createSessionRouter } from './session.routes'
