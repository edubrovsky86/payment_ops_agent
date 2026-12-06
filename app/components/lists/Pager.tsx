import Link from 'next/link'

/** Props of `Pager`: the range shown, and the links to the pages around it (null at either end). */
interface PagerProps {
  readonly first: number
  readonly last: number
  readonly total: number
  readonly previousHref: string | null
  readonly nextHref: string | null
}

const LABEL = 'Pages'
const PREVIOUS = 'Previous page'
const NEXT = 'Next page'

/** Where this page sits in a list ("Showing 51–100 of 107"), with links to the previous and next pages. */
export function Pager({ first, last, total, previousHref, nextHref }: PagerProps) {
  const showing = `Showing ${first}–${last} of ${total}`

  const previousLink = previousHref ? <Link href={previousHref}>{PREVIOUS}</Link> : null

  const nextLink = nextHref ? <Link href={nextHref}>{NEXT}</Link> : null

  return (
    <nav aria-label={LABEL} className="flex flex-wrap items-center gap-4">
      <p className="text-muted">{showing}</p>
      {previousLink}
      {nextLink}
    </nav>
  )
}
