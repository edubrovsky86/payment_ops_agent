import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, waitFor, within } from 'storybook/test'

import { Button } from './button'
import { Dialog } from './dialog'

const meta = {
  component: Dialog,
  args: {
    title: 'Change the proposed fix',
    trigger: <Button type="button">Edit</Button>,
    children: <p>The form goes here.</p>,
  },
} satisfies Meta<typeof Dialog>

export default meta

type Story = StoryObj<typeof meta>

/** Closed: only the trigger shows. */
export const Closed: Story = {}

/** Open: named by its title; Close returns focus to the trigger. */
export const OpenAndClose: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }))
    const body = within(canvasElement.ownerDocument.body)
    const dialog = await waitFor(() => body.getByRole('dialog', { name: 'Change the proposed fix' }))

    await expect(dialog).toHaveTextContent('The form goes here.')
    await userEvent.click(body.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull())
    await expect(canvas.getByRole('button', { name: 'Edit' })).toHaveFocus()
  },
}
