import type { ReactNode } from 'react'

import { Heading } from './ui/heading'

/** Page title with optional controls (filters, status) beside it. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <Heading level="page" className="text-xl font-bold">
        {title}
      </Heading>
      {children}
    </div>
  )
}
