import { expect, test, type Page } from '@playwright/test'

import { reloadUntilVisible, signIn } from './helpers'

/** From the smallest phone to the widest monitor `app/AGENTS.md` asks every page to fit. */
const WIDTHS = [320, 390, 768, 1280, 2560] as const
const VIEWPORT_HEIGHT = 900

/** The page's width beyond the viewport, in CSS pixels: 0 when nothing scrolls sideways. */
async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
}

test.describe('every page fits the screen', () => {
  test('no page scrolls sideways, from a 320px phone to a 2560px monitor', async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()

    await signIn(page, { role: 'Ops', name: 'Rhea' })
    await page.getByRole('button', { name: 'Load demo batch' }).click()
    await expect(page.getByRole('status').filter({ hasText: /Created \d+ payments/ })).toBeVisible()

    // A case with the longest values the batch has: a SEPA return carries the creditor IBAN and an evidence event id.
    await page.goto('/cases?status=needs_review&route=rules')
    const caseLink = page.getByRole('row').filter({ hasText: 'AC04' }).getByRole('link').first()

    await reloadUntilVisible(page, caseLink)
    const casePath = await caseLink.getAttribute('href')

    expect(casePath).not.toBeNull()

    const paths = ['/', '/cases', String(casePath), '/ledger', '/audit', '/evals']
    const overflowing: string[] = []

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT })

      for (const path of paths) {
        await page.goto(path)
        await page.waitForLoadState('networkidle')
        const overflow = await horizontalOverflow(page)

        if (overflow > 0) overflowing.push(`${path} at ${width}px: ${overflow}px too wide`)
      }
    }

    await context.close()

    // Signed out, for the login page.
    const loginContext = await browser.newContext()
    const login = await loginContext.newPage()

    for (const width of WIDTHS) {
      await login.setViewportSize({ width, height: VIEWPORT_HEIGHT })
      await login.goto('/login')
      const overflow = await horizontalOverflow(login)

      if (overflow > 0) overflowing.push(`/login at ${width}px: ${overflow}px too wide`)
    }

    await loginContext.close()

    expect(overflowing).toStrictEqual([])
  })
})
