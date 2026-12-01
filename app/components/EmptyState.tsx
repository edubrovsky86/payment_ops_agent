/** Shown when a list has no rows. */
export function EmptyState({ message }: { message: string }) {
  return <p className="rounded-md border border-border bg-surface p-4 text-sm text-muted">{message}</p>
}
