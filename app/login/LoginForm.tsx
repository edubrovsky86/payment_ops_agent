'use client'

import { useState } from 'react'
import { useFormStatus } from 'react-dom'

import { MAX_DISPLAY_NAME_LENGTH, Role } from '../../contract/auth/session'
import { Button } from '../components/ui/Button'
import { Field, Fieldset } from '../components/ui/Field'
import { Radio, TextInput } from '../components/ui/FormControls'
import { ROLE_LABEL } from '../components/roleLabels'
import { LoginStateType, preselectedRole } from './loginState'
import { useLogin } from './useLogin'

/**
 * Role picker, display name and a sign-in button. A form action resets the form when it ends, so after a failure the
 * radios fall back to the role that was tried. The name is controlled, which keeps it and lets the button wait for it.
 */
export function LoginForm() {
  const { state, signIn } = useLogin()
  const role = preselectedRole(state)
  const [displayName, setDisplayName] = useState('')

  return (
    <form action={signIn} className="flex flex-col gap-4">
      <Fieldset legend="Role" className="m-0 flex gap-4 rounded-sm border border-border p-3">
        {Object.values(Role).map((value) => (
          <Radio key={value} name="role" value={value} label={ROLE_LABEL[value]} defaultChecked={role === value} />
        ))}
      </Fieldset>
      <Field label="Display name">
        <TextInput
          name="displayName"
          value={displayName}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          required
          autoComplete="name"
          onValueChange={setDisplayName}
        />
      </Field>
      <SignInButton disabled={state.type === LoginStateType.SignedIn || displayName.trim() === ''} />
      {/* Always present, so the message is announced when it appears; while empty it takes no room. */}
      <p role="alert" className="empty:absolute">
        {state.type === LoginStateType.Failed ? state.message : ''}
      </p>
    </form>
  )
}

/** The submit button, disabled while the sign-in runs. */
function SignInButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus()

  return (
    <Button type="submit" variant="primary" disabled={disabled || pending}>
      Sign in
    </Button>
  )
}
