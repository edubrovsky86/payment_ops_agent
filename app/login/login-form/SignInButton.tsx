'use client'

import { useFormStatus } from 'react-dom'
import { Button } from '../../components/ui/Button'

/** The submit button, disabled while the sign-in runs. `describedBy` is the id of the hint that says what it needs. */
export function SignInButton({ disabled, describedBy }: { disabled: boolean; describedBy: string }) {
  const { pending } = useFormStatus()

  return (
    <Button type="submit" variant="primary" disabled={disabled || pending} aria-describedby={describedBy}>
      Sign in
    </Button>
  )
}
