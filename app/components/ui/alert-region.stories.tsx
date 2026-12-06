import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { AlertRegion } from './alert-region'

const meta = {
  component: AlertRegion,
  args: { children: 'The decision could not be recorded. Try again.' },
} satisfies Meta<typeof AlertRegion>

export default meta

type Story = StoryObj<typeof meta>

export const WithMessage: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('The decision could not be recorded. Try again.')
  },
}

/** No message: the region is mounted but takes no room. */
export const Empty: Story = {
  args: { children: '' },
  play: async ({ canvas }) => {
    const region = canvas.getByRole('alert')

    await expect(region).toBeEmptyDOMElement()
    await expect(getComputedStyle(region).position).toBe('absolute')
  },
}

export const DarkScheme: Story = { globals: { colorScheme: 'dark' } }
