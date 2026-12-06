import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { MockLoginNotice } from './mock-login-notice'

const meta = {
  component: MockLoginNotice,
} satisfies Meta<typeof MockLoginNotice>

export default meta

type Story = StoryObj<typeof meta>

export const Notice: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('complementary', { name: 'This login is a MOCK.' })).toBeVisible()
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
