/** What the auth module needs from the outside. */
export interface AuthConfig {
  /** Key for the HMAC signature (`SESSION_SECRET`). */
  readonly sessionSecret: string
  /** Send the cookie over HTTPS only. True in production. */
  readonly secureCookie: boolean
}
