import type { Metadata } from 'next'

import { Heading } from '../components/ui/Heading'
import { LoginForm } from './LoginForm'
import { MockLoginNotice } from './MockLoginNotice'

const PRODUCT_NAME = 'Payment Ops Agent'

export const metadata: Metadata = { title: 'Sign in' }

export default function LoginPage() {
  return (
    <main className="mx-auto my-8 box-content flex max-w-md flex-col gap-4 px-4">
      <Heading level="page" className="my-5 text-2xl font-bold">
        {PRODUCT_NAME}
      </Heading>
      <MockLoginNotice />
      <LoginForm />
    </main>
  )
}
