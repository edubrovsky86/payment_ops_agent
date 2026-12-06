import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { Heading } from './heading'

const meta = {
  component: Heading,
  args: { level: 'page', children: 'Cases' },
} satisfies Meta<typeof Heading>

export default meta

type Story = StoryObj<typeof meta>

export const Page: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Cases' })).toBeVisible()
  },
}

export const Section: Story = { args: { level: 'section', children: 'Proposal' } }

export const Subsection: Story = { args: { level: 'subsection', children: 'Payment facts' } }
