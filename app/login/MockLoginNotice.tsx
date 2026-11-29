import styles from './MockLoginNotice.module.css'

/** Says plainly that this login is a demo mock, not real authentication. */
export function MockLoginNotice() {
  return (
    <aside className={styles.notice} aria-labelledby="mock-login-title">
      <strong id="mock-login-title">This login is a MOCK.</strong>
      <p className={styles.text}>
        Anyone can pick any role and any name. The name is only recorded as the reviewer on approvals. There are no
        passwords and no real accounts, and all payment data is simulated.
      </p>
    </aside>
  )
}
