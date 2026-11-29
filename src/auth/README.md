# auth
**This is a MOCK login for the demo, not real authentication.** There are no passwords and no user store: anyone can pick any role (`ops` or `compliance`) and type a display name. It exists so the demo can show role-based access (`requireRole`) and a reviewer identity for approvals (the four-eyes rule) without building an identity system.

The session is `{ role, displayName }` in an httpOnly, SameSite=Lax cookie (`session`, Secure in production), signed with HMAC-SHA256 using `SESSION_SECRET` and checked with `timingSafeEqual`. A missing, malformed or tampered cookie means no session. The cookie is not encrypted, only signed.

- `sessionMiddleware(secret)`: sets `req.session`; skips `/_next/` and static files.
- `pageGuard()`: redirects page requests without a session to `/login` (`/api`, `/login` and static files pass).
- `requireSession()`, `requireRole(...roles)`: route guards, throw `UnauthorizedError` (401) or `ForbiddenError` (403).
- `createSessionRouter(config)`: `POST /api/session` (login, body `loginRequestSchema`), `GET /api/session` (current session, 401 without), `DELETE /api/session` (logout). Mounted by `src/server/app.ts`.
- Public: `/api/health`, `POST`/`DELETE /api/session`, the `/login` page. Everything else needs a session.

Depends on: express, errors, types. Config comes in as `AuthConfig` (no `process.env`).
