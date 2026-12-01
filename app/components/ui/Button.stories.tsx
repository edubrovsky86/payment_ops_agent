import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'

import { Button } from './Button'

const meta = {
  component: Button,
  args: { type: 'button', children: 'Retry payment', onClick: fn() },
} satisfies Meta<typeof Button>

export default meta

type Story = StoryObj<typeof meta>

export const Plain: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Retry payment' }))
    await expect(args.onClick).toHaveBeenCalledOnce()
  },
}

export const Primary: Story = { args: { variant: 'primary', children: 'Approve' } }

export const Danger: Story = { args: { variant: 'danger', children: 'Reject' } }

export const Disabled: Story = {
  args: { variant: 'primary', children: 'Approve', disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Approve' })).toBeDisabled()
  },
}

/** Every variant in the dark scheme, so the axe scan checks their contrast there too. */
export const DarkScheme: Story = {
  globals: { colorScheme: 'dark' },
  render: (args) => (
    <>
      <Button {...args}>Retry payment</Button>{' '}
      <Button {...args} variant="primary">
        Approve
      </Button>{' '}
      <Button {...args} variant="danger">
        Reject
      </Button>
    </>
  ),
}
