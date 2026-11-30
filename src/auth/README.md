# auth
**This is a MOCK login for the demo, not real authentication.** There are no passwords and no user store: anyone can pick any role (`ops` or `compliance`) and type a display name. It exists so the demo can show role-based access (`requireRole`) and a reviewer identity for approvals (the four-eyes rule) without building an identity system.

The session is `{ role, displayName }` in an httpOnly, SameSite=Lax cookie (`session`, Secure in production), signed with HMAC-SHA256 using `SESSION_SECRET` and checked with `timingSafeEqual`. A missing, malformed or tampered cookie means no session. The cookie is not encrypted, only signed. Sessions never expire server-side: only the cookie max-age limits them, and replaying a stolen cookie is accepted for the mock. Secure is set when `NODE_ENV === 'production'`, so a plain-http deployment that is not localhost drops the cookie.

- `sessionMiddleware(secret)`: sets `req.session`; always runs for `/api`; skips `/_next/` and an explicit list of public static files (`/favicon.ico`).
- `pageGuard()`: redirects page requests without a session to `/login` (`/api`, `/login`, `/_next/` and the public static files pass).
- `requireSession()`, `requireRole(...roles)`: route guards, throw `UnauthorizedError` (401) or `ForbiddenError` (403).
- `createSessionRouter(config)`: `POST /api/session` (login, body `loginRequestSchema`), `GET /api/session` (current session, 401 without), `DELETE /api/session` (logout). Mounted by `src/server/createApp.ts`.
- `/api` is deny-by-default: after `/health` and `/session`, `createApiRouter` applies `requireSession()`, so every other route needs a session and adds `requireRole`. Routing is case-sensitive.
- Public: `/api/health`, `POST`/`DELETE /api/session`, the `/login` page. Everything else needs a session.

`role.ts` (`Role`) and `sessionApi.ts` (the `Session` and login request schemas, also used by `app/`) are the contract of the session. Files: `authMiddleware.ts`, `sessionRouter.ts`, `sessionCookie.ts` (signing and the cookie constants), `authPaths.ts` (path constants), `authConfig.ts`.

Depends on: express, errors. Config comes in as `AuthConfig` (no `process.env`).
