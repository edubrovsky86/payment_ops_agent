/** Shown while a section waits for its data. Announced politely to assistive technology. */
export function LoadingState({ label }: { label: string }) {
  return (
    <p role="status" className="rounded-md border border-border bg-surface p-4 text-sm text-muted">
      {label}…
    </p>
  )
}
