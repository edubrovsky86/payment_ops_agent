import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn } from 'storybook/test'

import { Field } from '../field'
import { Select } from './select'
import { TextArea } from './text-area'
import { TextInput } from './text-input'

/** The fix actions a proposal can choose from, as a select shows them. */
const ACTION_OPTIONS = [
  { value: 'returnToSender', label: 'Return to sender' },
  { value: 'resendCorrected', label: 'Resend with corrections' },
  { value: 'escalate', label: 'Escalate' },
] as const

/** The args every story gets: a spy for the control's value-change handler. */
interface ControlArgs {
  readonly onValueChange: (value: string) => void
}

const meta: Meta<ControlArgs> = {
  title: 'components/ui/FormControls',
  args: { onValueChange: fn() },
}

export default meta

type Story = StoryObj<ControlArgs>

export const TextInputControl: Story = {
  name: 'TextInput',
  render: ({ onValueChange }) => (
    <Field label="Corrected beneficiary name">
      <TextInput onValueChange={onValueChange} />
    </Field>
  ),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Corrected beneficiary name' }), 'Jane')
    await expect(args.onValueChange).toHaveBeenLastCalledWith('Jane')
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
  render: ({ onValueChange }) => (
    <Field label="Message to the customer">
      <TextArea rows={4} onValueChange={onValueChange} />
    </Field>
  ),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Message to the customer' }), 'Hi')
    await expect(args.onValueChange).toHaveBeenLastCalledWith('Hi')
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
  render: ({ onValueChange }) => (
    <Field label="Action">
      <Select options={ACTION_OPTIONS} defaultValue="returnToSender" onValueChange={onValueChange} />
    </Field>
  ),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Action' }), 'Escalate')
    await expect(args.onValueChange).toHaveBeenLastCalledWith('escalate')
  },
}

export const SelectDisabled: Story = {
  render: () => (
    <Field label="Action">
      <Select options={ACTION_OPTIONS} defaultValue="escalate" disabled />
    </Field>
  ),
}
