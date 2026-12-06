import type { Metadata } from 'next'

import { Heading } from '../components/ui/heading'
import { LoginForm } from './login-form/login-form'
import { MockLoginNotice } from './mock-login-notice'

export const metadata: Metadata = { title: 'Sign in' }

export default function LoginPage() {
  return (
    <main className="mx-auto my-8 box-content flex max-w-md flex-col gap-4 px-4">
      <Heading level="page" className="my-5 text-2xl font-bold">
        Payment Ops Agent
      </Heading>
      <MockLoginNotice />
      <LoginForm />
    </main>
  )
}
