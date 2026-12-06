'use client'

import { useId, useState } from 'react'
import { MAX_DISPLAY_NAME_LENGTH, Role } from '../../../contract/auth/session.types'
import { AlertRegion } from '../../components/ui/AlertRegion'
import { Field } from '../../components/ui/Field'
import { Fieldset } from '../../components/ui/Fieldset'
import { Radio } from '../../components/ui/form-controls/Radio'
import { TextInput } from '../../components/ui/form-controls/TextInput'
import { ROLE_LABEL } from '../../components/shell/roleLabels.consts'
import { LoginStateType, preselectedRole } from '../loginState'
import { useLogin } from '../useLogin'
import { SignInButton } from './SignInButton'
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
