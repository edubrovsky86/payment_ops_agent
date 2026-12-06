'use client'

import { useId, useState } from 'react'
import { useFormStatus } from 'react-dom'

import { MAX_DISPLAY_NAME_LENGTH, Role } from '../../contract/auth/session'
import { AlertRegion } from '../components/ui/alert-region'
import { Button } from '../components/ui/button'
import { Field, Fieldset } from '../components/ui/field'
import { Radio, TextInput } from '../components/ui/form-controls'
import { ROLE_LABEL } from '../components/shell/role-labels'
import { LoginStateType, preselectedRole } from './login-state'
import { useLogin } from './use-login'

/** The submit button, disabled while the sign-in runs. `describedBy` is the id of the hint that says what it needs. */
function SignInButton({ disabled, describedBy }: { disabled: boolean; describedBy: string }) {
  const { pending } = useFormStatus()

  return (
    <Button type="submit" variant="primary" disabled={disabled || pending} aria-describedby={describedBy}>
      Sign in
    </Button>
  )
}

/**
 * Role picker, display name and a sign-in button. A form action resets the form when it ends, so after a failure the
 * radios fall back to the role that was tried. The name is controlled, which keeps it and lets the button wait for it.
 */
export function LoginForm() {
  const { state, signIn } = useLogin()
  const role = preselectedRole(state)
  const [displayName, setDisplayName] = useState('')
  const nameHintId = useId()

  return (
    <form action={signIn} className="flex flex-col gap-4">
      <Fieldset legend="Role" className="flex gap-4">
        {Object.values(Role).map((value) => (
          <Radio key={value} name="role" value={value} label={ROLE_LABEL[value]} defaultChecked={role === value} />
        ))}
      </Fieldset>
      <Field label="Display name" hint={{ id: nameHintId, text: 'Enter a name to sign in.' }}>
        <TextInput
          name="displayName"
          value={displayName}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          required
          autoComplete="name"
          onValueChange={setDisplayName}
        />
      </Field>
      <SignInButton
        disabled={state.type === LoginStateType.SignedIn || displayName.trim() === ''}
        describedBy={nameHintId}
      />
      <AlertRegion>{state.type === LoginStateType.Failed ? state.message : ''}</AlertRegion>
    </form>
  )
}
