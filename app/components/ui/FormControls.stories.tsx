import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'

import { Field } from './Field'
import { Select, TextArea, TextInput } from './FormControls'

/** The fix actions a proposal can choose from, as a select shows them. */
const ACTION_OPTIONS = [
  { value: 'returnToSender', label: 'Return to sender' },
  { value: 'resendCorrected', label: 'Resend with corrections' },
  { value: 'escalate', label: 'Escalate' },
] as const

/** The args every story gets: a spy for the control's value-change handler. */
interface ControlArgs {
  readonly onChange: (value: string) => void
}

const meta: Meta<ControlArgs> = {
  title: 'components/ui/FormControls',
  args: { onChange: fn() },
}

export default meta

type Story = StoryObj<ControlArgs>

export const TextInputControl: Story = {
  name: 'TextInput',
  render: ({ onChange }) => (
    <Field label="Corrected beneficiary name">
      <TextInput onChange={onChange} />
    </Field>
  ),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Corrected beneficiary name' }), 'Jane')
    await expect(args.onChange).toHaveBeenLastCalledWith('Jane')
  },
}

export const TextInputDisabled: Story = {
  render: () => (
    <Field label="Corrected beneficiary name">
      <TextInput defaultValue="Jane Doe" disabled />
    </Field>
  ),
}

export const TextAreaControl: Story = {
  name: 'TextArea',
  render: ({ onChange }) => (
    <Field label="Message to the customer">
      <TextArea rows={4} onChange={onChange} />
    </Field>
  ),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Message to the customer' }), 'Hi')
    await expect(args.onChange).toHaveBeenLastCalledWith('Hi')
  },
}

export const TextAreaDisabled: Story = {
  render: () => (
    <Field label="Message to the customer">
      <TextArea rows={4} defaultValue="Sending…" disabled />
    </Field>
  ),
}

export const SelectControl: Story = {
  name: 'Select',
  render: ({ onChange }) => (
    <Field label="Action">
      <Select options={ACTION_OPTIONS} defaultValue="returnToSender" onChange={onChange} />
    </Field>
  ),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Action' }), 'Escalate')
    await expect(args.onChange).toHaveBeenLastCalledWith('escalate')
  },
}

export const SelectDisabled: Story = {
  render: () => (
    <Field label="Action">
      <Select options={ACTION_OPTIONS} defaultValue="escalate" disabled />
    </Field>
  ),
}
