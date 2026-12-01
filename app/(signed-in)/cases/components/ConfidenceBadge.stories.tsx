import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { Confidence } from '../../../../contract/gateway/proposal'
import { ConfidenceBadge } from './ConfidenceBadge'

const meta = {
  component: ConfidenceBadge,
  args: { confidence: Confidence.High },
} satisfies Meta<typeof ConfidenceBadge>

export default meta

type Story = StoryObj<typeof meta>

export const High: Story = {}

export const Medium: Story = { args: { confidence: Confidence.Medium } }

export const Low: Story = { args: { confidence: Confidence.Low } }
