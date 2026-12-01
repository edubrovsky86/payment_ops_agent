import type { ReactNode } from 'react'

/** Props of `DescriptionList`. */
interface DescriptionListProps {
  readonly children: ReactNode
  readonly className?: string
  readonly label?: string
}

/** Pairs of a term and its value (facts about a payment, counts per status). */
export function DescriptionList({ children, className, label }: DescriptionListProps) {
  return (
    <dl className={className} aria-label={label}>
      {children}
    </dl>
  )
}

/** Groups one term with its value, for styling the pair as a unit. */
export function DescriptionGroup({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={className}>{children}</div>
}

/** The term of a pair. */
export function Term({ children }: { children: ReactNode }) {
  return <dt>{children}</dt>
}

/** The value of a pair. */
export function Description({ children, className }: { children: ReactNode; className?: string }) {
  return <dd className={className}>{children}</dd>
}
