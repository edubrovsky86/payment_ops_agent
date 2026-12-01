import type { ReactNode } from 'react'

/** Props of `Box`. `role` marks a box whose content is announced as soon as it appears. */
interface BoxProps {
  readonly children: ReactNode
  readonly className?: string
  readonly role?: 'alert'
}

/** A block with no meaning of its own, laid out by the caller's class. */
export function Box({ children, className, role }: BoxProps) {
  return (
    <div className={className} role={role}>
      {children}
    </div>
  )
}
