'use client'

import { useState, type FormEvent } from 'react'

import { Role } from '../../contract/auth/session'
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
    <form className={styles.form} onSubmit={onSubmit}>
      <fieldset className={styles.roles}>
        <legend>Role</legend>
        {Object.values(Role).map((value) => (
          <label key={value} className={styles.radio}>
            <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} />
            {ROLE_LABEL[value]}
          </label>
        ))}
      </fieldset>
      <label className={styles.field}>
        Display name
        <input
          type="text"
          name="displayName"
          value={displayName}
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          required
          autoComplete="name"
          onChange={(event) => setDisplayName(event.target.value)}
        />
      </label>
      <button type="submit" className={styles.submit} disabled={busy || displayName.trim() === ''}>
        Sign in
      </button>
      {state.type === LoginStateType.Failed ? <p role="alert">{state.message}</p> : null}
    </form>
  )
}
