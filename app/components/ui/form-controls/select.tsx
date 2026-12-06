'use client'

import { cn } from '../class-names'
import { useFieldDescribedBy } from '../field'
import type { ValueChange } from './value-change.types'
import { CONTROL_CLASS } from './control-class.consts'

import type { ComponentProps } from 'react'

/** One choice of a `Select`. */
export interface SelectOption {
  readonly value: string
  readonly label: string
}

/**
 * Props of `Select`: the native select props, with `options` instead of children. Set `value` and `onValueChange` for a
 * controlled select, or `name` and `defaultValue` in a plain form.
 */
type SelectProps = Omit<ComponentProps<'select'>, 'children'> & {
  readonly options: readonly SelectOption[]
  readonly onValueChange?: ValueChange
}

/** A drop-down choice. Put it in a `Field` for its label. */
export function Select({
  options,
  onChange,
  onValueChange,
  className,
  'aria-describedby': describedBy,
  ...native
}: SelectProps) {
  return (
    <select
      {...native}
      aria-describedby={useFieldDescribedBy(describedBy)}
      // Dimmed while disabled, as the browser's own style does (Preflight resets it).
      className={cn(CONTROL_CLASS, 'disabled:opacity-70', className)}
      onChange={(event) => {
        onChange?.(event)
        onValueChange?.(event.target.value)
      }}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}
