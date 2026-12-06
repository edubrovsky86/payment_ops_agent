'use client'

import { cn } from './class-names'

import type { ComponentProps } from 'react'

/** Props of `Fieldset`: the native fieldset props, named by `legend`. */
type FieldsetProps = ComponentProps<'fieldset'> & { readonly legend: string }

/** A group of related controls (a set of radio buttons) named by its legend, in a thin box. */
export function Fieldset({ legend, children, className, ...native }: FieldsetProps) {
  return (
    <fieldset {...native} className={cn('rounded-sm border border-border p-3', className)}>
      <legend className="px-0.5">{legend}</legend>
      {children}
    </fieldset>
  )
}
