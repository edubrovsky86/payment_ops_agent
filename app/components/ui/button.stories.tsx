import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'

import { Button } from './button'
import { LinkButton } from './link-button'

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

/** Disabled, it stays in the tab order (so its reason can be read) but ignores activation. */
export const Disabled: Story = {
  args: { variant: 'primary', children: 'Approve', disabled: true },
  play: async ({ args, canvas, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'Approve' })

    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await userEvent.tab()
    await expect(button).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await userEvent.click(button)
    await expect(args.onClick).not.toHaveBeenCalled()
  },
}

/** Records submissions of the form in `DisabledSubmit`. */
const formSubmitted = fn()

/** A disabled submit button doesn't submit its form, by click or by Enter in a field. */
export const DisabledSubmit: Story = {
  beforeEach: () => {
    formSubmitted.mockClear()
  },
  render: () => (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        formSubmitted()
      }}
    >
      <input aria-label="Note" />
      <Button type="submit" disabled>
        Reject
      </Button>
    </form>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Reject' }))
    await userEvent.type(canvas.getByRole('textbox', { name: 'Note' }), 'x{Enter}')
    await expect(formSubmitted).not.toHaveBeenCalled()
  },
}

/** Every variant in the dark scheme, so the axe scan checks their contrast there too. */
/** A link that looks like the main button, for an action that goes to another page. It is still a link. */
export const PrimaryLink: Story = {
  render: () => (
    <LinkButton href="/cases?status=needs_review" variant="primary">
      Review cases
    </LinkButton>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Review cases' })).toHaveAttribute(
      'href',
      '/cases?status=needs_review',
    )
  },
}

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
