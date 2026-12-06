import type { Metadata } from 'next'
import Link from 'next/link'

import { PageHeader } from './components/PageHeader'

const TITLE = 'Page not found'
const EXPLANATION = "This page doesn't exist, or your role can't see it."
const BACK_LINK = 'Back to the overview'

export const metadata: Metadata = { title: TITLE }

/**
 * A URL that matches no page. It stays outside the shell: the shell reads the session, which would make every route
 * outside the signed-in group (the login page) render on demand. Signed-in pages that call `notFound()` get
 * `(signed-in)/not-found.tsx`, inside the shell.
 */
export default function NotFound() {
  return (
    <main className="mx-auto box-content flex max-w-content flex-col items-start gap-4 p-6">
      <PageHeader title={TITLE} />
      <p>{EXPLANATION}</p>
      <Link href="/">{BACK_LINK}</Link>
    </main>
  )
}
