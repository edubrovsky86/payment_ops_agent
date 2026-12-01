import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import { ApiClientProvider } from './api-client/ApiClientProvider'
import './styles/globals.css'
import './styles/tokens.css'

export const metadata: Metadata = {
  title: { template: '%s · Payment Ops Agent', default: 'Payment Ops Agent' },
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ApiClientProvider>{children}</ApiClientProvider>
      </body>
    </html>
  )
}
