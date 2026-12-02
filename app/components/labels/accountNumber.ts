/** An IBAN: two letters, two check digits, then 11 to 30 letters or digits (ISO 13616). */
const IBAN_PATTERN = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/
/** IBANs are printed in groups of four, as on a bank statement. */
const IBAN_GROUP_SIZE = 4

/**
 * Splits an account number into the groups it is printed in, so a reader can compare it character by character. An
 * IBAN comes back in groups of four; anything else (a wallet address) comes back whole.
 * @param account - the account number as stored
 * @returns the groups to print, in order
 */
export function accountNumberGroups(account: string): readonly string[] {
  if (!IBAN_PATTERN.test(account)) return [account]

  const groups: string[] = []

  for (let start = 0; start < account.length; start += IBAN_GROUP_SIZE) {
    groups.push(account.slice(start, start + IBAN_GROUP_SIZE))
  }

  return groups
}
