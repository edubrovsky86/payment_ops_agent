import type { ReactNode } from 'react'

import styles from './Button.module.css'

/** What the button does in its form: run its own handler, or submit the form. */
type ButtonType = 'button' | 'submit'

/** Look of a button: the main action, a destructive one, or a plain one. */
const BUTTON_VARIANT_CLASS = { plain: styles.plain, primary: styles.primary, danger: styles.danger } as const

/** Props of `Button`. */
interface ButtonProps {
  readonly children: ReactNode
  readonly type: ButtonType
  readonly variant?: keyof typeof BUTTON_VARIANT_CLASS
  readonly disabled?: boolean
  readonly onClick?: () => void
  readonly 'aria-describedby'?: string | undefined
  readonly className?: string
}

/** A real button, reachable and operable by keyboard. Its type is always explicit. */
export function Button({
  children,
  type,
  variant = 'plain',
  disabled,
  onClick,
  'aria-describedby': describedBy,
  className,
}: ButtonProps) {
  const variantClass = BUTTON_VARIANT_CLASS[variant]

  return (
    <button
      type={type}
      className={className === undefined ? variantClass : `${variantClass} ${className}`}
      disabled={disabled}
      aria-describedby={describedBy}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
