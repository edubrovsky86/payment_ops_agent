import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import { SignedInShell } from '../components/SignedInShell'

export const metadata: Metadata = {
  title: { template: '%s · Payment Ops Agent', default: 'Payment Ops Agent' },
}

/** Every signed-in page renders inside the shell, which is rendered once here. */
export default function SignedInLayout({ children }: { children: ReactNode }) {
  return <SignedInShell>{children}</SignedInShell>
}
