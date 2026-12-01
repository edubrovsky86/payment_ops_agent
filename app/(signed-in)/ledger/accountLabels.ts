/** Accounts the demo seed funds the customers from. Their names are fixed in `db/seed/seedAccounts.ts`. */
const FUNDING_ACCOUNT_NAMES: readonly string[] = ['funding_sepa', 'funding_stable']

/** The text the ledger explorer shows for a funding account. */
export const FUNDING_ACCOUNT_LABEL = 'Demo funding (opening balances)'

/** The note under the ledger title about the funding accounts. */
export const FUNDING_NOTE = 'Funding is the simulated source of customer opening balances; it is negative by design.'

/**
 * The name to show for an account: a plain label for a funding account, the account name otherwise.
 * @param name - the account name from the API
 * @returns the display text
 */
export function accountDisplayName(name: string): string {
  return FUNDING_ACCOUNT_NAMES.includes(name) ? `${FUNDING_ACCOUNT_LABEL}: ${name}` : name
}
