# auth

**This is a MOCK login, not real authentication.** No passwords, no user store: anyone picks a role and types a display name. It exists to show role-based access and a reviewer identity for the four-eyes rule.

- **Session:** `{ role, displayName }` in an httpOnly, SameSite=Lax cookie (Secure in production), HMAC-SHA256-signed with `SESSION_SECRET` and checked in constant time. Signed, not encrypted. A missing, malformed or tampered cookie means no session.
- **Limits:** sessions never expire server-side (only the cookie max-age), and a replayed stolen cookie is accepted.
- **Deny by default:** everything except `/api/health`, the session routes and `/login` needs a session. Pages redirect to `/login`; API routes answer 401, or 403 for the wrong role.
