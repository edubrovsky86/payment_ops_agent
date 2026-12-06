import type { Metadata } from 'next'
import Link from 'next/link'

import { PageHeader } from '../components/PageHeader'

const TITLE = 'Page not found'
const EXPLANATION = "This page doesn't exist, or your role can't see it."
const BACK_LINK = 'Back to the overview'

export const metadata: Metadata = { title: TITLE }

/** A signed-in page that called `notFound()`: an unknown case, or one the role can't see. Renders inside the shell. */
export default function SignedInNotFound() {
  return (
    <>
      <PageHeader title={TITLE} />
      <p>{EXPLANATION}</p>
      <Link href="/" className="self-start">
        {BACK_LINK}
      </Link>
    </>
  )
}
