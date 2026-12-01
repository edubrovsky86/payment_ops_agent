import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { mockApiClient } from '../../.storybook/mockApiClient'
import { Role } from '../../contract/auth/session'
import { AppShell, SessionBar } from './AppShell'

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
