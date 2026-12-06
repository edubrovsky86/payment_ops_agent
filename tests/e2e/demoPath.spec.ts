import { expect, test } from '@playwright/test'

import { expectNoAxeViolations, reloadUntilVisible, signIn } from './helpers'

/** The small closed-account (AC04) payment of the demo batch: a rule proposes return to sender, one approval is enough. */
const RULES_CASE_AMOUNT = '1,200.00 EUR'
/** A closed-account payment at or above DUAL_APPROVAL_AMOUNT (10,000): two different reviewers must approve. */
const DUAL_APPROVAL_CASE_AMOUNT = '18,500.00 EUR'
/** The regulatory (RR04) payment of the demo batch: the case is for `compliance` only, who return or ask. */
const COMPLIANCE_CASE_AMOUNT = '9,000.00 EUR'
/** A payment to a listed name: screening refuses it at creation, so it never becomes a case. */
const SCREENED_PAYMENT_AMOUNT = '12,000.00 EUR'

test.describe('demo path', () => {
  test('loads the batch, approves a fix and shows the money back, with compliance cases hidden from ops', async ({
    browser,
  }) => {
    const opsContext = await browser.newContext()
    const ops = await opsContext.newPage()

    await ops.goto('/login')
    await expectNoAxeViolations(ops)

    await signIn(ops, { role: 'Ops', name: 'Ana' })

    await expect(ops.getByTestId('suspense-indicator')).toBeVisible()
    await expectNoAxeViolations(ops)

    await ops.getByRole('button', { name: 'Load demo batch' }).click()

    await expect(ops.getByRole('status').filter({ hasText: /Created \d+ payments/ })).toBeVisible()

    await ops.goto('/cases?status=needs_review&route=rules')

    const rulesRow = ops
      .getByRole('row')
      .filter({ hasText: RULES_CASE_AMOUNT })
      .filter({ hasText: 'AC04' })
      .filter({ hasText: 'Needs review' })
      .first()

    await reloadUntilVisible(ops, rulesRow)
    await expectNoAxeViolations(ops)

    await rulesRow.getByRole('link').click()

    await expect(ops.getByRole('heading', { name: new RegExp(`^Return ${RULES_CASE_AMOUNT} to `) })).toBeVisible()
    await expect(ops.getByText('Proposed by the rules')).toBeVisible()
    await expectNoAxeViolations(ops)

    await ops.getByRole('button', { name: 'Approve return' }).click()

    await expect(ops.getByText('Return approved and carried out.').last()).toBeVisible()
    await expect(ops.getByRole('heading', { name: 'Closed', exact: true })).toBeVisible()
    await expect(ops.getByRole('button', { name: 'Approve return' })).toHaveCount(0)

    const transactions = ops.getByRole('region', { name: 'Ledger transactions of this case' })

    await expect(transactions.getByText('Fix: return to sender')).toBeVisible()
    await expect(transactions.getByText('SEPA suspense')).toBeVisible()
    await expect(transactions.getByText(`-${RULES_CASE_AMOUNT}`)).toBeVisible()
    await expect(transactions.getByText(RULES_CASE_AMOUNT, { exact: true })).toBeVisible()
    await expectNoAxeViolations(ops)

    await ops.getByRole('link', { name: 'Overview' }).click()

    await expect(ops.getByTestId('suspense-indicator')).toHaveText(
      /^Suspense (holds money for \d+ open case\(s\)|is zero)/,
    )

    const closedCount = ops.getByLabel('Cases by status').locator('div').filter({ hasText: 'Closed' }).locator('dd')

    await expect(closedCount).not.toHaveText('0')
    await expectNoAxeViolations(ops)

    await ops.goto('/cases?status=needs_review&route=rules')

    const dualRow = ops
      .getByRole('row')
      .filter({ hasText: DUAL_APPROVAL_CASE_AMOUNT })
      .filter({ hasText: 'Needs review' })
      .first()

    await reloadUntilVisible(ops, dualRow)
    const dualHref = (await dualRow.getByRole('link').getAttribute('href')) ?? '/cases/none'

    await ops.goto(dualHref)

    await expect(
      ops.getByText('Two operations specialists must approve this return. You would be the first.'),
    ).toBeVisible()

    await ops.getByRole('button', { name: 'Approve return' }).click()

    await expect(ops.getByText('You approved. One more operations specialist must approve it.')).toBeVisible()
    await expect(ops.getByRole('button', { name: 'Approve return' })).toBeDisabled()
    await expectNoAxeViolations(ops)

    const secondContext = await browser.newContext()
    const second = await secondContext.newPage()

    await signIn(second, { role: 'Ops', name: 'Ben' })
    await second.goto(dualHref)
    await second.getByRole('button', { name: 'Approve return' }).click()

    await expect(second.getByRole('heading', { name: 'Closed', exact: true })).toBeVisible()

    await secondContext.close()

    await ops.goto('/cases')

    await expect(ops.getByText(/cases with compliance are not shown for your role/)).toBeVisible()
    await expect(ops.getByRole('row').filter({ hasText: COMPLIANCE_CASE_AMOUNT })).toHaveCount(0)
    await expectNoAxeViolations(ops)

    const complianceContext = await browser.newContext()
    const compliance = await complianceContext.newPage()

    await signIn(compliance, { role: 'Compliance', name: 'Dana' })
    await compliance.goto('/cases?status=escalated&route=compliance')
    const complianceRow = compliance.getByRole('row').filter({ hasText: COMPLIANCE_CASE_AMOUNT }).first()

    await reloadUntilVisible(compliance, complianceRow)
    await expect(compliance.getByRole('row').filter({ hasText: SCREENED_PAYMENT_AMOUNT })).toHaveCount(0)
    await expectNoAxeViolations(compliance)
    const complianceHref = await complianceRow.getByRole('link').getAttribute('href')

    expect(complianceHref).toMatch(/^\/cases\//)

    await compliance.goto(complianceHref ?? '/cases/none')
    await expect(compliance.getByText(/asks the customer for documents/)).toBeVisible()
    await expect(compliance.getByRole('combobox', { name: 'Action' }).getByRole('option')).toHaveText([
      'Choose a fix',
      'Return to sender',
      'Request information',
    ])
    await expectNoAxeViolations(compliance)

    await ops.goto(complianceHref ?? '/cases/none')

    await expect(ops.getByRole('heading', { name: 'Page not found' })).toBeVisible()
    await expectNoAxeViolations(ops)

    await opsContext.close()
    await complianceContext.close()
  })

  test('shows the eval scores to a signed-in ops user', async ({ page }) => {
    await signIn(page, { role: 'Ops', name: 'Ana' })

    await page.getByRole('link', { name: 'Evals' }).click()

    await expect(page.getByRole('heading', { name: 'Evals', exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Run scripted evals' }).click()

    await expect(page.getByRole('columnheader', { name: 'Rules only (real code)' }).first()).toBeVisible()
    await expect(page.getByText('Gates pass').first()).toBeVisible()
    await expectNoAxeViolations(page)
  })
})
