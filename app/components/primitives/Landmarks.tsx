import type { ReactNode } from 'react'

/** Props of a landmark laid out by the caller's class. */
interface LandmarkProps {
  readonly children: ReactNode
  readonly className?: string
}

/** The banner at the top of the page. */
export function Header({ children, className }: LandmarkProps) {
  return <header className={className}>{children}</header>
}

/** The main content of the page. One per page. */
export function Main({ children, className }: LandmarkProps) {
  return <main className={className}>{children}</main>
}

/** A navigation landmark, named by `label`. */
export function Nav({ children, label }: { children: ReactNode; label: string }) {
  return <nav aria-label={label}>{children}</nav>
}

/** Props of `Aside`. `labelledBy` is the id of the element that names it. */
interface AsideProps extends LandmarkProps {
  readonly labelledBy: string
}

/** Content set apart from the main flow (a notice), named by one of its elements. */
export function Aside({ children, className, labelledBy }: AsideProps) {
  return (
    <aside className={className} aria-labelledby={labelledBy}>
      {children}
    </aside>
  )
}
