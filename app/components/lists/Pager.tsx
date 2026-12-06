import Link from 'next/link'

/** Props of `Pager`: the range shown, and the links to the pages around it (null at either end). */
interface PagerProps {
  readonly first: number
  readonly last: number
  readonly total: number
  readonly previousHref: string | null
  readonly nextHref: string | null
}

/** Where this page sits in a list ("Showing 51–100 of 107"), with links to the previous and next pages. */
export function Pager({ first, last, total, previousHref, nextHref }: PagerProps) {
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center gap-4">
      <p className="text-muted">
        Showing {first}–{last} of {total}
      </p>
      {previousHref ? <Link href={previousHref}>Previous page</Link> : null}
      {nextHref ? <Link href={nextHref}>Next page</Link> : null}
    </nav>
  )
}
