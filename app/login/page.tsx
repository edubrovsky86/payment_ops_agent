import { Heading } from '../components/primitives/Heading'
import { Main } from '../components/primitives/Landmarks'
import { LoginForm } from './LoginForm'
import styles from './page.module.css'
import { MockLoginNotice } from './MockLoginNotice'

export default function LoginPage() {
  return (
    <Main className={styles.page}>
      <Heading level="page">Payment Ops Agent</Heading>
      <MockLoginNotice />
      <LoginForm />
    </Main>
  )
}
