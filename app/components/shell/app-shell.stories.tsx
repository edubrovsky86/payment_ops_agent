import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { mockApiClient } from '../../../.storybook/mock-api-client'
import { Role } from '../../../contract/auth/session.types'
import { AppShell } from './app-shell'
import { SessionBar } from './session-bar'

const meta = {
  component: AppShell,
  args: {
    sessionBar: <SessionBar session={{ role: Role.Ops, displayName: 'Ana' }} />,
    children: <p>Page content.</p>,
  },
  parameters: {
    layout: 'fullscreen',
    nextjs: { navigation: { pathname: '/cases' } },
    ...mockApiClient({ logout: () => Promise.resolve() }),
  },
} satisfies Meta<typeof AppShell>

export default meta

type Story = StoryObj<typeof meta>

export const Ops: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('navigation', { name: 'Main' })).toBeVisible()
    await expect(canvas.getByText('Ops')).toBeVisible()
    await expect(canvas.getByRole('main')).toHaveTextContent('Page content.')
  },
}

export const Compliance: Story = {
  args: { sessionBar: <SessionBar session={{ role: Role.Compliance, displayName: 'Dana' }} /> },
}

/** While the session loads, the frame and the content are already there. */
export const SessionLoading: Story = { args: { sessionBar: null } }

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }

/**
 * On a 320px phone the navigation takes a row of its own under the title and session, and scrolls sideways inside
 * that row; the page itself never scrolls sideways.
 */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvas, canvasElement }) => {
    const nav = canvas.getByRole('navigation', { name: 'Main' })
    const page = canvasElement.ownerDocument.documentElement

    await expect(nav.scrollWidth).toBeGreaterThan(nav.clientWidth)
    await expect(page.scrollWidth).toBe(page.clientWidth)
  },
}
