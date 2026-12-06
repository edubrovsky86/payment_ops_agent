import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, waitFor } from 'storybook/test'

import { Button } from './Button'
import { notify, Toaster } from './Toaster'

const meta = {
  component: Toaster,
  render: () => (
    <>
      <Button type="button" onClick={() => notify('Return approved and carried out.')}>
        Approve return
      </Button>
      <Toaster />
    </>
  ),
} satisfies Meta<typeof Toaster>

export default meta

type Story = StoryObj<typeof meta>

/** A confirmation appears after the action that caused it. */
export const AfterAnAction: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Approve return' }))
    await waitFor(() => expect(canvas.getByText('Return approved and carried out.')).toBeVisible())
  },
}
