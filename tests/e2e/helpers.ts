import { expect, type Page } from '@playwright/test'

/** How long the rails and the case processor may take to turn the demo batch into cases (simulated delay 5 s, polling 2 s). */
export const CASES_APPEAR_TIMEOUT_MS = 60_000

/**
 * Signs in through the mock login page.
 * @param page - the browser page
 * @param login - role label as shown on the page and a display name
 */
export async function signIn(
  page: Page,
  login: { readonly role: 'Ops' | 'Compliance'; readonly name: string },
): Promise<void> {
  await page.goto('/login')
  await page.getByRole('radio', { name: login.role }).check()
  await page.getByLabel('Display name').fill(login.name)
  await page.getByRole('button', { name: 'Sign in' }).click()

  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
}

/**
 * Reloads the page until the locator is visible. The cases appear on their own as the rails answer and the case
 * processor works, so the page is re-read from the server meanwhile.
 * @param page - the browser page
 * @param locator - what to wait for
 */
export async function reloadUntilVisible(page: Page, locator: ReturnType<Page['locator']>): Promise<void> {
  await expect(async () => {
    await page.reload()

    await expect(locator).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: CASES_APPEAR_TIMEOUT_MS, intervals: [1_000] })
}
