import Link from 'next/link'

import { cn } from '../../ui/classNames'

/** One section of the main navigation, filled and marked `aria-current` when it is the one shown. */
export function NavBarLink({ href, label, current }: { href: string; label: string; current: boolean }) {
  const ariaCurrent = current ? 'page' : undefined
  const className = cn(
    'block rounded-md px-3 py-1.5 font-medium text-muted no-underline hover:bg-neutral-subtle hover:text-fg',
    current && 'bg-info-subtle text-info-fg hover:bg-info-subtle hover:text-info-fg',
  )

  return (
    <Link href={href} aria-current={ariaCurrent} className={className}>
      {label}
    </Link>
  )
}
