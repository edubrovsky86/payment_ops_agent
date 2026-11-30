# auth
**This is a MOCK login for the demo, not real authentication.** There are no passwords and no user store: anyone can pick a role and type a display name. It exists so the demo can show role-based access and a reviewer identity for approvals (the four-eyes rule) without building an identity system.

The session is `{ role, displayName }` in an httpOnly, SameSite=Lax cookie, signed with HMAC-SHA256 using `SESSION_SECRET` and checked in constant time. A missing, malformed or tampered cookie means no session. The cookie is signed, not encrypted. Sessions never expire server-side (only the cookie max-age limits them) and replaying a stolen cookie is accepted for the mock. The cookie is Secure in production.

- **Middleware.** `sessionMiddleware` sets `req.session` (it skips `/_next/` and public static files), `pageGuard` redirects page requests without a session to `/login`, and `requireSession` and `requireRole` guard routes by throwing `UnauthorizedError` (401) or `ForbiddenError` (403).
- **Session router.** `createSessionRouter` serves login, current session and logout under `/api/session`; `src/server/` mounts it.
- **Contract.** `role.ts` and `sessionApi.ts` define the roles and the session and login schemas, which `app/` also uses.
- **Deny by default.** Besides `/api/health`, the session routes and the `/login` page, everything needs a session.

Depends on: express, zod, contract, errors. Configuration comes in as `AuthConfig` (no `process.env`).
