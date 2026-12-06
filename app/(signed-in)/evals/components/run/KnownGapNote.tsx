/** Says how many fixtures are left out of the resolved rate because they measure a documented gap. */
export function KnownGapNote({ count }: { count: number }) {
  if (count === 0) return null

  const gaps = count === 1 ? 'gap' : 'gaps'
  const note = `${count} known ${gaps} excluded from the resolved rate (a documented limit of screening, not a result of the model).`

  return <p className="text-sm text-muted">{note}</p>
}
