/** Public API of `src/auth`: what other modules may import. Everything else in the module is internal. */

export { pageGuard } from './auth-middleware/page-guard'
export { requireRole, requireSession } from './auth-middleware/auth-middleware'
export { sessionMiddleware } from './auth-middleware/session-middleware'
export type { AuthConfig } from './session-cookie'
export { createSessionRouter } from './session-router'
