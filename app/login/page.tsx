import { LoginForm } from './LoginForm'
import styles from './page.module.css'
import { MockLoginNotice } from './MockLoginNotice'

export default function LoginPage() {
  return (
    <main className={styles.page}>
      <h1>Payment Ops Agent</h1>
      <MockLoginNotice />
      <LoginForm />
    </main>
  )
}
