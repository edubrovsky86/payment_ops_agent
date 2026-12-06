'use client'

import { cn } from '../class-names'
import { useFieldDescribedBy } from '../field'
import type { ValueChange } from './value-change.types'
import { CONTROL_CLASS } from './control-class.consts'

import type { ComponentProps } from 'react'

/** Props of `TextArea`: the native textarea props. `rows` is the visible height in lines; `onValueChange` gets the value. */
type TextAreaProps = ComponentProps<'textarea'> & { readonly onValueChange?: ValueChange }

/** Several lines of text. Put it in a `Field` for its label. */
export function TextArea({
  onChange,
  onValueChange,
  className,
  'aria-describedby': describedBy,
  ...native
}: TextAreaProps) {
  return (
    <textarea
      {...native}
      aria-describedby={useFieldDescribedBy(describedBy)}
      className={cn(CONTROL_CLASS, className)}
      onChange={(event) => {
        onChange?.(event)
        onValueChange?.(event.target.value)
      }}
    />
  )
}
