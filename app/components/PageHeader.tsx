import type { ReactNode } from 'react'

import { Heading } from './ui/Heading'

/** Page title with optional controls (filters, status) beside it. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-4">
      <Heading level="page" className="m-0 text-xl">
        {title}
      </Heading>
      {children}
    </div>
  )
}
