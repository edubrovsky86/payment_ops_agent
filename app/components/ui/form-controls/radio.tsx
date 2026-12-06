'use client'

import type { ComponentProps } from 'react'

/** Props of `Radio`: the native input props of one radio button, with its visible label. */
type RadioProps = Omit<ComponentProps<'input'>, 'type'> & { readonly label: string }

/** One radio button with its label. Group several in a `Fieldset`. Native props go to the input. */
export function Radio({ label, className, ...native }: RadioProps) {
  return (
    <label className="flex items-center gap-2">
      <input {...native} type="radio" className={className} />
      {label}
    </label>
  )
}
