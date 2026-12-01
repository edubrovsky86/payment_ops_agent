import type { ComponentProps } from 'react'

/** Heading element per level of the document outline. */
const HEADING_ELEMENT = { page: 'h1', section: 'h2', subsection: 'h3' } as const

/** Props of `Heading`: the native heading props. `level` is the place in the outline. */
type HeadingProps = ComponentProps<'h1'> & { readonly level: keyof typeof HEADING_ELEMENT }

/**
 * A heading at the given outline level: the page title, a section or a part of a section. It has no look of its own;
 * the caller sizes it.
 */
export function Heading({ level, ...native }: HeadingProps) {
  const Element = HEADING_ELEMENT[level]

  return <Element {...native} />
}
