'use client'

import { useFormStatus } from 'react-dom'

import { Button } from '../components/ui/Button'

/** The button's text. */
const SIGN_IN_LABEL = 'Sign in'

/** The submit button, disabled while the sign-in runs. `describedBy` is the id of the hint that says what it needs. */
export function SignInButton({ disabled, describedBy }: { disabled: boolean; describedBy: string }) {
  const { pending } = useFormStatus()
  const busy = disabled || pending

  return (
    <Button type="submit" variant="primary" disabled={busy} aria-describedby={describedBy}>
      {SIGN_IN_LABEL}
    </Button>
  )
}
