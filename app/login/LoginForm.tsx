'use client'

import { useState, type FormEvent } from 'react'

import { Role } from '../../contract/auth/session'
import { Button } from '../components/primitives/Button'
import { Field, Fieldset } from '../components/primitives/Field'
import { Form } from '../components/primitives/Form'
import { Radio, TextInput } from '../components/primitives/FormControls'
import { Text } from '../components/primitives/Text'
import { ROLE_LABEL } from '../components/roleLabels'
import { DEFAULT_LOGIN_ROLE, LoginStateType } from './loginState'
import styles from './LoginForm.module.css'
import { useLogin } from './useLogin'

const MAX_DISPLAY_NAME_LENGTH = 60

/** Role picker, display name and a sign-in button. */
export function LoginForm() {
  const { state, signIn } = useLogin()
  const [role, setRole] = useState<Role>(DEFAULT_LOGIN_ROLE)
  const [displayName, setDisplayName] = useState('')
  const busy = state.type === LoginStateType.Submitting || state.type === LoginStateType.SignedIn

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    signIn({ role, displayName: displayName.trim() })
  }

  return (
    <Form className={styles.form} onSubmit={onSubmit}>
      <Fieldset legend="Role" className={styles.roles}>
        {Object.values(Role).map((value) => (
          <Radio
            key={value}
            name="role"
            value={value}
            label={ROLE_LABEL[value]}
            checked={role === value}
            onChange={() => setRole(value)}
          />
        ))}
      </Fieldset>
      <Field label="Display name">
        <TextInput
          name="displayName"
          value={displayName}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          required
          autoComplete="name"
          onChange={setDisplayName}
        />
      </Field>
      <Button type="submit" variant="primary" disabled={busy || displayName.trim() === ''}>
        Sign in
      </Button>
      {state.type === LoginStateType.Failed ? <Text role="alert">{state.message}</Text> : null}
    </Form>
  )
}
