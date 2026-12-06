import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { StatusRegion } from './status-region'

const meta = {
  component: StatusRegion,
  args: { children: 'Decision recorded. Case is now Closed.' },
} satisfies Meta<typeof StatusRegion>

export default meta

type Story = StoryObj<typeof meta>

export const WithMessage: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Decision recorded. Case is now Closed.')
  },
}

/** No message: the region is mounted but takes no room. */
export const Empty: Story = {
  args: { children: '' },
  play: async ({ canvas }) => {
    const region = canvas.getByRole('status')

    await expect(region).toBeEmptyDOMElement()
    await expect(getComputedStyle(region).position).toBe('absolute')
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
