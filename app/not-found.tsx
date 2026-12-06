import type { Metadata } from 'next'
import Link from 'next/link'

import { PageHeader } from './components/page-header'

export const metadata: Metadata = { title: 'Page not found' }

/**
 * A URL that matches no page. It stays outside the shell: the shell reads the session, which would make every route
 * outside the signed-in group (the login page) render on demand. Signed-in pages that call `notFound()` get
 * `(signed-in)/not-found.tsx`, inside the shell.
 */
export default function NotFound() {
  return (
    <main className="mx-auto box-content flex max-w-content flex-col items-start gap-4 p-6">
      <PageHeader title="Page not found" />
      <p>This page doesn&apos;t exist, or your role can&apos;t see it.</p>
      <Link href="/">Back to the overview</Link>
    </main>
  )
}
