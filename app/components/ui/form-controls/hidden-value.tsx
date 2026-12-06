'use client'

/** A value a GET form sends without showing it (the queue's tab, kept when the filters are applied). */
export function HiddenValue({ name, value }: { name: string; value: string }) {
  return <input type="hidden" name={name} value={value} />
}
