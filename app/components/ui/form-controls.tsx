'use client'

import type { ComponentProps } from 'react'

import { cn } from './class-names'
import { useFieldDescribedBy } from './field'

/** Called with the control's new value. The native `onChange`, which gets the event, still works too. */
type ValueChange = (value: string) => void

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

/** Props of `TextInput`: the native input props for one line of text. `onValueChange` gets the new value. */
type TextInputProps = Omit<ComponentProps<'input'>, 'type'> & { readonly onValueChange?: ValueChange }

/** Props of `TextArea`: the native textarea props. `rows` is the visible height in lines; `onValueChange` gets the value. */
type TextAreaProps = ComponentProps<'textarea'> & { readonly onValueChange?: ValueChange }

/** Props of `Radio`: the native input props of one radio button, with its visible label. */
type RadioProps = Omit<ComponentProps<'input'>, 'type'> & { readonly label: string }

/** The look of a text control or select. It inherits the font of the `Field` label around it, at normal weight. */
const CONTROL_CLASS = 'rounded-sm border border-border bg-surface p-2 font-normal text-fg'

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

/** One radio button with its label. Group several in a `Fieldset`. Native props go to the input. */
export function Radio({ label, className, ...native }: RadioProps) {
  return (
    <label className="flex items-center gap-2">
      <input {...native} type="radio" className={className} />
      {label}
    </label>
  )
}

/** A value a GET form sends without showing it (the queue's tab, kept when the filters are applied). */
export function HiddenValue({ name, value }: { name: string; value: string }) {
  return <input type="hidden" name={name} value={value} />
}
