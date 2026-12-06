import type { Metadata } from 'next'
import Link from 'next/link'

import { PageHeader } from '../components/page-header'

export const metadata: Metadata = { title: 'Page not found' }

/** A signed-in page that called `notFound()`: an unknown case, or one the role can't see. Renders inside the shell. */
export default function SignedInNotFound() {
  return (
    <>
      <PageHeader title="Page not found" />
      <p>This page doesn&apos;t exist, or your role can&apos;t see it.</p>
      <Link href="/" className="self-start">
        Back to the overview
      </Link>
    </>
  )
}
