import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Joins class names and resolves Tailwind conflicts so the later class wins. A component passes its own classes
 * first and its caller's `className` last, so `cn('px-4 text-muted', 'px-2')` gives `'text-muted px-2'`.
 * Falsy values are dropped, so a class can be added on a condition: `cn('px-4', isBusy && 'opacity-50')`.
 * @param classes - class strings, conditional values, arrays or `{ class: condition }` objects
 * @returns the merged class string
 */
export function cn(...classes: ClassValue[]): string {
  return twMerge(clsx(classes))
}
