/**
 * Turns a camelCase key into a label.
 * @param key - for example `creditorName`
 * @returns for example `Creditor name`
 */
export function humanizeKey(key: string): string {
  const spaced = key.replace(/([A-Z])/g, ' $1').toLowerCase()

  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}
