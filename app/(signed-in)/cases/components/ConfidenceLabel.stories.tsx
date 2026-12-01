import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { Confidence } from '../../../../contract/gateway/proposal'
import { ConfidenceLabel } from './ConfidenceLabel'

const meta = {
  component: ConfidenceLabel,
  args: { confidence: Confidence.High },
} satisfies Meta<typeof ConfidenceLabel>

export default meta

type Story = StoryObj<typeof meta>

export const High: Story = {}

export const Medium: Story = { args: { confidence: Confidence.Medium } }

export const Low: Story = { args: { confidence: Confidence.Low } }
