import AxeBuilder from '@axe-core/playwright'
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

/** A title with at least one visible character. */
const NON_EMPTY_TITLE = /\S/

/**
 * Runs axe on the page as it is now and fails on any violation, naming each rule and the elements it flagged. It runs
 * axe's default rules, the same as the Storybook a11y addon, on whole pages rather than single components.
 * It first waits for the page to have a title: a page whose title comes from async metadata can lose it for a moment
 * while it refreshes after an action (seen in CI), and axe scanning in that gap would flag a page that settles with one.
 * @param page - the browser page
 */
export async function expectNoAxeViolations(page: Page): Promise<void> {
  await expect(page, 'page has no document title (axe document-title)').toHaveTitle(NON_EMPTY_TITLE)
  const { violations } = await new AxeBuilder({ page }).analyze()

  expect(
    violations.map((violation) => ({ rule: violation.id, targets: violation.nodes.map((node) => node.target) })),
  ).toStrictEqual([])
}
