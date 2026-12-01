import type { Metadata } from 'next'

import { Heading } from '../components/ui/Heading'
import { LoginForm } from './LoginForm'
import { MockLoginNotice } from './MockLoginNotice'

export const metadata: Metadata = { title: 'Sign in' }

export default function LoginPage() {
  return (
    <main className="mx-auto my-8 flex max-w-md flex-col gap-4 px-4">
      <Heading level="page">Payment Ops Agent</Heading>
      <MockLoginNotice />
      <LoginForm />
    </main>
  )
}
