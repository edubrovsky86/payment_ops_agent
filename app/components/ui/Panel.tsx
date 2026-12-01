import { useId, type ComponentProps } from 'react'

import { cn } from './classNames'

/** Props of `Panel`: the native section props, named by its visible `title`. */
type PanelProps = Omit<ComponentProps<'section'>, 'title'> & { readonly title: string }

/** A titled box of content: a section named by its heading. */
export function Panel({ title, children, className, ...native }: PanelProps) {
  const titleId = useId()

  return (
    <section
      {...native}
      aria-labelledby={titleId}
      className={cn('rounded-md border border-border bg-surface p-4', className)}
    >
      <h2 id={titleId} className="mt-0 mb-3 text-lg">
        {title}
      </h2>
      {children}
    </section>
  )
}
