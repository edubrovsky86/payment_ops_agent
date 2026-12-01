import type { Decorator, Preview } from '@storybook/nextjs-vite'
import { z } from 'zod'

import { ApiClientContext } from '../app/api-client/ApiClientProvider'
import '../app/styles/globals.css'
import '../app/styles/tokens.css'
import { createMockApiClient, readMockApiClientCalls } from './mockApiClient'

/** The toolbar's colour schemes. Each sets `data-color-scheme` on the root, which the tokens follow. */
const ColorScheme = { Light: 'light', Dark: 'dark' } as const
const colorSchemeSchema = z.enum([ColorScheme.Light, ColorScheme.Dark])

const withColorScheme: Decorator = (Story, context) => {
  document.documentElement.dataset['colorScheme'] = colorSchemeSchema.parse(context.globals['colorScheme'])

  return <Story />
}

/** Client components get a mock `ApiClient` with the story's `parameters.apiClient` calls, never the network. */
const withMockApiClient: Decorator = (Story, context) => {
  const client = createMockApiClient(readMockApiClientCalls(context.parameters['apiClient']))

  return (
    <ApiClientContext value={client}>
      <Story />
    </ApiClientContext>
  )
}

const preview: Preview = {
  decorators: [withMockApiClient, withColorScheme],
  globalTypes: {
    colorScheme: {
      description: 'Colour scheme the design tokens use',
      toolbar: {
        title: 'Colour scheme',
        icon: 'mirror',
        items: [
          { value: ColorScheme.Light, title: 'Light' },
          { value: ColorScheme.Dark, title: 'Dark' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { colorScheme: ColorScheme.Light },
  parameters: {
    // An axe violation fails the story's test, not only the a11y panel.
    a11y: { test: 'error' },
    // The app uses the App Router: next/navigation hooks get Storybook's router mock.
    nextjs: { appDirectory: true },
  },
}

export default preview
