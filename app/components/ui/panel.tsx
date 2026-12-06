import { useId, type ComponentProps } from 'react'

import { cn } from './class-names'

/**
 * The bordered box content sits in: `Panel`, the empty, loading and error states, and feature forms and cards. Combine
 * it with `cn` when a caller changes part of it (`cn(SURFACE_CLASS, 'border-danger')`).
 */
export const SURFACE_CLASS = 'rounded-md border border-border bg-surface p-4'

/** Props of `Panel`: the native section props, named by its visible `title`. */
type PanelProps = Omit<ComponentProps<'section'>, 'title'> & { readonly title: string }

/** A titled box of content: a section named by its heading. Its children stack with a gap between them. */
export function Panel({ title, children, className, ...native }: PanelProps) {
  const titleId = useId()

  return (
    <section {...native} aria-labelledby={titleId} className={cn(SURFACE_CLASS, 'flex flex-col gap-3', className)}>
      <h2 id={titleId} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  )
}
