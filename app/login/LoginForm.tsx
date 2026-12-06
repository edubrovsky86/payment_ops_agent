'use client'

import { useId, useState } from 'react'
import { useFormStatus } from 'react-dom'

import { MAX_DISPLAY_NAME_LENGTH, Role } from '../../contract/auth/session.types'
import { AlertRegion } from '../components/ui/AlertRegion'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { Fieldset } from '../components/ui/Fieldset'
import { Radio } from '../components/ui/form-controls/Radio'
import { TextInput } from '../components/ui/form-controls/TextInput'
import { ROLE_LABEL } from '../components/shell/roleLabels.consts'
import { LoginStateType, preselectedRole } from './loginState'
import { useLogin } from './useLogin'

/** The labels of the form's controls and the name's hint. */
const LABEL = { role: 'Role', displayName: 'Display name', signIn: 'Sign in' } as const
const NAME_HINT = 'Enter a name to sign in.'

/** Every role with its label, as radio choices. */
const ROLE_OPTIONS = Object.values(Role).map((value) => ({ value, label: ROLE_LABEL[value] }))

/** The submit button, disabled while the sign-in runs. `describedBy` is the id of the hint that says what it needs. */
function SignInButton({ disabled, describedBy }: { disabled: boolean; describedBy: string }) {
  const { pending } = useFormStatus()
  const busy = disabled || pending

  return (
    <Button type="submit" variant="primary" disabled={busy} aria-describedby={describedBy}>
      {LABEL.signIn}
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
  const hint = { id: nameHintId, text: NAME_HINT }
  const disabled = state.type === LoginStateType.SignedIn || displayName.trim() === ''
  const alert = state.type === LoginStateType.Failed ? state.message : ''

  return (
    <form action={signIn} className="flex flex-col gap-4">
      <Fieldset legend={LABEL.role} className="flex gap-4">
        {ROLE_OPTIONS.map((option) => (
          <Radio
            key={option.value}
            name="role"
            value={option.value}
            label={option.label}
            defaultChecked={role === option.value}
          />
        ))}
      </Fieldset>
      <Field label={LABEL.displayName} hint={hint}>
        <TextInput
          name="displayName"
          value={displayName}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          required
          autoComplete="name"
          onValueChange={setDisplayName}
        />
      </Field>
      <SignInButton disabled={disabled} describedBy={nameHintId} />
      <AlertRegion>{alert}</AlertRegion>
    </form>
  )
}
