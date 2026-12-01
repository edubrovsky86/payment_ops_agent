import type { ReactNode } from 'react'

/** Props of `Text`. `inline` renders a run of text inside a line instead of a paragraph. */
interface TextProps {
  readonly children?: ReactNode
  readonly inline?: boolean
  readonly className?: string | undefined
  readonly id?: string
  readonly role?: 'status' | 'alert'
  readonly 'data-testid'?: string
}

/** A paragraph, or a run of text inside a line. `role` announces it to assistive technology. */
export function Text({ children, inline = false, className, id, role, 'data-testid': testId }: TextProps) {
  const Element = inline ? 'span' : 'p'

  return (
    <Element className={className} id={id} role={role} data-testid={testId}>
      {children}
    </Element>
  )
}

/** Props of `Strong`. */
interface StrongProps {
  readonly children: ReactNode
  readonly className?: string
  readonly id?: string
}

/** Text of strong importance. */
export function Strong({ children, className, id }: StrongProps) {
  return (
    <strong className={className} id={id}>
      {children}
    </strong>
  )
}

/** An identifier or other machine text, shown as code. */
export function Code({ children }: { children: ReactNode }) {
  return <code>{children}</code>
}
