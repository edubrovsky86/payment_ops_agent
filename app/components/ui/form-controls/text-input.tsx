'use client'

import { cn } from '../class-names'
import { useFieldDescribedBy } from '../field'
import type { ValueChange } from './value-change.types'
import { CONTROL_CLASS } from './control-class.consts'

import type { ComponentProps } from 'react'

/** Props of `TextInput`: the native input props for one line of text. `onValueChange` gets the new value. */
type TextInputProps = Omit<ComponentProps<'input'>, 'type'> & { readonly onValueChange?: ValueChange }

/** A single line of text. Put it in a `Field` for its label. */
export function TextInput({
  onChange,
  onValueChange,
  className,
  'aria-describedby': describedBy,
  ...native
}: TextInputProps) {
  return (
    <input
      {...native}
      type="text"
      aria-describedby={useFieldDescribedBy(describedBy)}
      className={cn(CONTROL_CLASS, className)}
      onChange={(event) => {
        onChange?.(event)
        onValueChange?.(event.target.value)
      }}
    />
  )
}
