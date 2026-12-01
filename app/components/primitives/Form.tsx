import type { FormEvent, ReactNode } from 'react'

/** Props of `Form`. A filter form sets `method="get"` and `action` so it works without client JavaScript. */
interface FormProps {
  readonly children: ReactNode
  readonly label?: string
  readonly className?: string
  readonly method?: 'get'
  readonly action?: string
  readonly onSubmit?: (event: FormEvent<HTMLFormElement>) => void
}

/** A form, named for assistive technology by `label`. */
export function Form({ children, label, className, method, action, onSubmit }: FormProps) {
  return (
    <form method={method} action={action} className={className} aria-label={label} onSubmit={onSubmit}>
      {children}
    </form>
  )
}
