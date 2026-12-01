import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { Role } from '../../contract/auth/session'
import { NavBar } from './NavBar'

const meta = {
  component: NavBar,
  args: { role: Role.Ops },
  parameters: { nextjs: { navigation: { pathname: '/cases/case_1' } } },
} satisfies Meta<typeof NavBar>

export default meta

type Story = StoryObj<typeof meta>

/** On a case page, Cases is the current section. */
export const InCases: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Cases' })).toHaveAttribute('aria-current', 'page')
    await expect(canvas.getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current')
  },
}

export const OnOverview: Story = {
  parameters: { nextjs: { navigation: { pathname: '/' } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
  },
}

export const Compliance: Story = { args: { role: Role.Compliance } }
