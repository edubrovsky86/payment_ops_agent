'use client'

import { createContext, use, useId, type ComponentProps, type ReactNode } from 'react'

import { cn } from './class-names'

/**
 * Props of `Field`. `hint` is a short help text. Give it an `id` only when another element (a button) points to it
 * too; otherwise one is generated.
 */
interface FieldProps {
  readonly label: string
  readonly children: ReactNode
  readonly hint?: { readonly id?: string; readonly text: string }
}

/** Props of `Fieldset`: the native fieldset props, named by `legend`. */
type FieldsetProps = ComponentProps<'fieldset'> & { readonly legend: string }

/** The id of the hint of the `Field` around a control, which the control's `aria-describedby` points to. */
const FieldHintContext = createContext<string | undefined>(undefined)

/**
 * The control's `aria-describedby`: its own ids, plus the hint of the `Field` around it.
 * @param own - the ids the control was given
 * @returns the ids to set, or `undefined` for none
 */
export function useFieldDescribedBy(own: string | undefined): string | undefined {
  const hintId = use(FieldHintContext)
  const ids = [hintId, own].filter((id) => id !== undefined && id !== '')

  return ids.length === 0 ? undefined : ids.join(' ')
}

/**
 * A form control with its visible label. The label wraps the control, so clicking it focuses the control. The hint
 * sits outside the label, and the kit's controls point to it with `aria-describedby`.
 */
export function Field({ label, children, hint }: FieldProps) {
  const generatedHintId = useId()
  const labelled = (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      {children}
    </label>
  )

  if (!hint) return labelled

  const hintId = hint.id ?? generatedHintId

  return (
    <FieldHintContext value={hintId}>
      <div className="flex flex-col gap-1">
        {labelled}
        <p id={hintId} className="text-sm text-muted">
          {hint.text}
        </p>
      </div>
    </FieldHintContext>
  )
}

/** A group of related controls (a set of radio buttons) named by its legend, in a thin box. */
export function Fieldset({ legend, children, className, ...native }: FieldsetProps) {
  return (
    <fieldset {...native} className={cn('rounded-sm border border-border p-3', className)}>
      <legend className="px-0.5">{legend}</legend>
      {children}
    </fieldset>
  )
}
