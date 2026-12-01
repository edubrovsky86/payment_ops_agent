import type { ReactNode } from 'react'

import styles from './Field.module.css'

/** Props of `Field`. `hint` is a short help text other controls can point to with its `id`. */
interface FieldProps {
  readonly label: string
  readonly children: ReactNode
  readonly hint?: { readonly id: string; readonly text: string }
}

/** A form control with its visible label. The label wraps the control, so clicking it focuses the control. */
export function Field({ label, children, hint }: FieldProps) {
  return (
    <label className={styles.field}>
      {label}
      {children}
      {hint ? (
        <span id={hint.id} className={styles.hint}>
          {hint.text}
        </span>
      ) : null}
    </label>
  )
}

/** Props of `Fieldset`. */
interface FieldsetProps {
  readonly legend: string
  readonly children: ReactNode
  readonly className?: string
}

/** A group of related controls (a set of radio buttons) named by its legend. */
export function Fieldset({ legend, children, className }: FieldsetProps) {
  return (
    <fieldset className={className}>
      <legend>{legend}</legend>
      {children}
    </fieldset>
  )
}
