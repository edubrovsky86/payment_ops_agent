import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { Field } from './field'
import { Fieldset } from './fieldset'
import { Radio } from './form-controls/radio'
import { TextArea } from './form-controls/text-area'
import { TextInput } from './form-controls/text-input'

const meta = {
  component: Field,
  args: { label: 'Display name', children: <TextInput name="displayName" /> },
} satisfies Meta<typeof Field>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: 'Display name' })).toBeEnabled()
  },
}

/** The hint sits outside the label and describes the control. */
export const WithHint: Story = {
  args: {
    label: 'Rejection note',
    hint: { text: 'A note is required to reject.' },
    children: <TextArea rows={3} />,
  },
  play: async ({ canvas }) => {
    const note = canvas.getByRole('textbox', { name: 'Rejection note' })

    await expect(note).toHaveAccessibleDescription('A note is required to reject.')
  },
}

export const Disabled: Story = {
  args: { label: 'Display name', children: <TextInput name="displayName" defaultValue="Ana" disabled /> },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox', { name: 'Display name' })).toBeDisabled()
  },
}

/** A `Fieldset` groups radio buttons under its legend. */
export const RadioGroup: Story = {
  render: () => (
    <Fieldset legend="Role">
      <Radio name="role" value="ops" label="Ops" defaultChecked />
      <Radio name="role" value="compliance" label="Compliance" />
    </Fieldset>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('radio', { name: 'Compliance' }))
    await expect(canvas.getByRole('radio', { name: 'Compliance' })).toBeChecked()
    await expect(canvas.getByRole('group', { name: 'Role' })).toBeVisible()
  },
}
