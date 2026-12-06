/**
 * The database the e2e run uses: its own, on the server `DATABASE_URL` points to, so the demo batch's payments and
 * cases never fill the development database's open-case budget. Every run drops and recreates it.
 */
export const E2E_DATABASE_NAME = 'payment_ops_e2e'

/**
 * The connection string of the e2e database.
 * @param baseUrl - `DATABASE_URL`, the development database on the same server
 * @returns the same server and credentials, with the e2e database's name
 */
export function e2eDatabaseUrl(baseUrl: string): string {
  const url = new URL(baseUrl)

  url.pathname = `/${E2E_DATABASE_NAME}`

  return url.toString()
}
