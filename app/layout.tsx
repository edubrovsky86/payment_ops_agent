import type { ReactNode } from 'react'

import { ApiClientProvider } from './api-client/ApiClientProvider'
import './styles/tokens.css'

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ApiClientProvider>{children}</ApiClientProvider>
      </body>
    </html>
  )
}
