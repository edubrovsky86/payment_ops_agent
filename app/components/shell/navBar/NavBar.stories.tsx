import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { Role } from '../../../../contract/auth/session.types'
import { NavBar } from './NavBar'

const meta = {
  component: NavBar,
  args: { role: Role.Ops },
  parameters: { nextjs: { navigation: { pathname: '/cases/case_1' } } },
} satisfies Meta<typeof NavBar>

export default meta

type Story = StoryObj<typeof meta>

/** On a case page, Cases is the current section: filled, and the only link marked `aria-current`. */
export const InCases: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Cases' })).toHaveAttribute('aria-current', 'page')
    await expect(canvas.getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current')
  },
}

/** No link is underlined: the bar is navigation, not text links. */
export const NoUnderlines: Story = {
  play: async ({ canvas }) => {
    for (const link of canvas.getAllByRole('link')) {
      await expect(getComputedStyle(link).textDecorationLine).toBe('none')
    }
  },
}

export const OnOverview: Story = {
  parameters: { nextjs: { navigation: { pathname: '/' } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
  },
}

export const Compliance: Story = { args: { role: Role.Compliance } }

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
