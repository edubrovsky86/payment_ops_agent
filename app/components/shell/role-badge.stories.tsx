import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { Role } from '../../../contract/auth/session.types'
import { RoleBadge } from './role-badge'

const meta = {
  component: RoleBadge,
  args: { role: Role.Ops },
} satisfies Meta<typeof RoleBadge>

export default meta

type Story = StoryObj<typeof meta>

export const Ops: Story = {}

export const Compliance: Story = { args: { role: Role.Compliance } }
