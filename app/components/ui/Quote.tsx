import type { ComponentProps, ReactNode } from 'react'

import { cn } from './classNames'

/** Props of `Quote`: the native figure props, with a caption that says where the quote came from. */
type QuoteProps = ComponentProps<'figure'> & { readonly caption: ReactNode }

/** Text quoted from someone else (a customer message), set apart from the app's own text and captioned. */
export function Quote({ children, caption, className, ...native }: QuoteProps) {
  return (
    <figure {...native} className={cn('m-0', className)}>
      <blockquote className="m-0 border-s-3 border-border ps-3">{children}</blockquote>
      <figcaption className="text-sm text-muted">{caption}</figcaption>
    </figure>
  )
}
