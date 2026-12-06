/** Small counts read better as words. */
const COUNT_WORD: Readonly<Record<number, string>> = { 1: 'One', 2: 'Two', 3: 'Three' }

export function countWord(count: number): string {
  return COUNT_WORD[count] ?? String(count)
}
