import type { ReactNode } from 'react'

/** Heading element per level of the document outline. */
const HEADING_ELEMENT = { page: 'h1', section: 'h2', subsection: 'h3' } as const

/** Props of `Heading`. `level` is the place in the outline: the page title, a section or a part of a section. */
interface HeadingProps {
  readonly children: ReactNode
  readonly level: keyof typeof HEADING_ELEMENT
  readonly className?: string
  readonly id?: string
}

/** A heading at the given outline level. */
export function Heading({ children, level, className, id }: HeadingProps) {
  const Element = HEADING_ELEMENT[level]

  return (
    <Element className={className} id={id}>
      {children}
    </Element>
  )
}
