/**
 * Runs `work` on every item, with at most `limit` running at once.
 * @param items - the items to work on
 * @param limit - the maximum number of `work` calls at once
 * @param work - the work for one item; it must handle its own errors
 */
export async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0

  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const item = items[next]

      next += 1

      if (item !== undefined) await work(item)
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}
