import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { AuditTrail } from './AuditTrail'

const meta = {
  component: AuditTrail,
  args: {
    entries: [
      { at: '2026-03-02T10:00:00.000Z', description: 'Case opened' },
      { at: '2026-03-02T10:00:02.000Z', description: 'Rule proposed return to sender' },
      { at: '2026-03-02T10:05:00.000Z', description: 'Ana approved' },
    ],
  },
} satisfies Meta<typeof AuditTrail>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}
