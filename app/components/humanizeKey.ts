/** Each uppercase letter, which starts a new word in a camelCase key. */
const UPPERCASE_LETTER = /([A-Z])/g

/**
 * Turns a camelCase key into a label.
 * @param key - for example `creditorName`
 * @returns for example `Creditor name`
 */
export function humanizeKey(key: string): string {
  const spaced = key.replace(UPPERCASE_LETTER, ' $1').toLowerCase()

  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}
