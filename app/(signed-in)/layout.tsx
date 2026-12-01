import type { ReactNode } from 'react'

import { SignedInShell } from '../components/SignedInShell'

/** Every signed-in page renders inside the shell, which is rendered once here. */
export default function SignedInLayout({ children }: { children: ReactNode }) {
  return <SignedInShell>{children}</SignedInShell>
}
