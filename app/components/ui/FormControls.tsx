'use client'

import type { ComponentProps } from 'react'

import { cn } from './classNames'
import { useFieldDescribedBy } from './Field'

/**
 * The look of a text control or select. Controls sit in a `Field`, whose label sets the font; `box` repeats the
 * label's family, size and line height at normal weight.
 */
const CONTROL_CLASS = {
  box: 'rounded-sm border border-border bg-surface p-2 font-sans text-sm leading-normal font-normal text-fg',
} as const

/** A control's value-change handler: it gets the new value, not the event. */
type ValueChange = (value: string) => void

/** One choice of a `Select`. */
export interface SelectOption {
  readonly value: string
  readonly label: string
}

/**
 * Props of `Select`: the native select props, with `options` instead of children. Set `value` and `onChange` for a
 * controlled select, or `name` and `defaultValue` in a plain form.
 */
type SelectProps = Omit<ComponentProps<'select'>, 'children' | 'onChange'> & {
  readonly options: readonly SelectOption[]
  readonly onChange?: ValueChange
}

/** A drop-down choice. Put it in a `Field` for its label. */
export function Select({ options, onChange, className, 'aria-describedby': describedBy, ...native }: SelectProps) {
  return (
    <select
      {...native}
      aria-describedby={useFieldDescribedBy(describedBy)}
      className={cn(CONTROL_CLASS.box, className)}
      onChange={onChange ? (event) => onChange(event.target.value) : undefined}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

/** Props of `TextInput`: the native input props for one line of text. `onChange` gets the new value. */
type TextInputProps = Omit<ComponentProps<'input'>, 'type' | 'onChange'> & { readonly onChange?: ValueChange }

/** A single line of text. Put it in a `Field` for its label. */
export function TextInput({ onChange, className, 'aria-describedby': describedBy, ...native }: TextInputProps) {
  return (
    <input
      {...native}
      type="text"
      aria-describedby={useFieldDescribedBy(describedBy)}
      className={cn(CONTROL_CLASS.box, className)}
      onChange={onChange ? (event) => onChange(event.target.value) : undefined}
    />
  )
}

/** Props of `TextArea`: the native textarea props. `rows` is the visible height in lines; `onChange` gets the value. */
type TextAreaProps = Omit<ComponentProps<'textarea'>, 'onChange'> & { readonly onChange?: ValueChange }

/** Several lines of text. Put it in a `Field` for its label. */
export function TextArea({ onChange, className, 'aria-describedby': describedBy, ...native }: TextAreaProps) {
  return (
    <textarea
      {...native}
      aria-describedby={useFieldDescribedBy(describedBy)}
      className={cn(CONTROL_CLASS.box, className)}
      onChange={onChange ? (event) => onChange(event.target.value) : undefined}
    />
  )
}

/** Props of `Radio`: the native input props of one radio button, with its visible label. */
type RadioProps = Omit<ComponentProps<'input'>, 'type'> & { readonly label: string }

/** One radio button with its label. Group several in a `Fieldset`. Native props go to the input. */
export function Radio({ label, ...native }: RadioProps) {
  return (
    <label className="flex items-center gap-2">
      <input {...native} type="radio" />
      {label}
    </label>
  )
}
