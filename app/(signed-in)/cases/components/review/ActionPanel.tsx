import { useId, type ReactNode } from 'react'

import { Heading } from '../../../../components/ui/Heading'

/** Props of `ActionPanel`. `subtitle` sits under the title; `action` is a control beside it (Edit). */
interface ActionPanelProps {
  readonly title: string
  readonly subtitle?: string
  readonly action?: ReactNode
  readonly children: ReactNode
}

/**
 * The box beside a case where the reader acts on it: decide a proposal, choose a fix, or see why there is nothing to
 * do. Outlined in the accent colour, the one place on the page that asks for a decision.
 */
export function ActionPanel({ title, subtitle, action, children }: ActionPanelProps) {
  const titleId = useId()

  const subtitleNote = subtitle ? <p className="text-sm text-muted">{subtitle}</p> : null

  return (
    <aside aria-labelledby={titleId} className="flex flex-col gap-4 rounded-md border-2 border-accent bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Heading level="section" id={titleId} className="text-lg leading-snug font-bold">
            {title}
          </Heading>
          {subtitleNote}
        </div>
        {action}
      </div>
      {children}
    </aside>
  )
}
