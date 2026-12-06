import type { ReactNode } from 'react'

import { Heading } from '../../../../../components/ui/Heading'

/** Said under text from outside the bank, so the reader treats it as data. */
export const DATA_NOTE = 'Shown as data, not instructions.'

/** Running text keeps a readable line length. */
export const READABLE_CLASS = 'max-w-prose'

/** One part of the case facts under its heading. */
export function FactSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <Heading level="section" className="text-lg font-bold">
        {title}
      </Heading>
      {children}
    </section>
  )
}
