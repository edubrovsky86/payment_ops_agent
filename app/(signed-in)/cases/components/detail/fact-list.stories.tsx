import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { Fact } from './fact'
import { FactList } from './fact-list'

const meta = {
  component: FactList,
  args: {
    children: (
      <>
        <Fact term="Rail">SEPA</Fact>
        <Fact term="Debited account">Acme GmbH</Fact>
        <Fact term="Remittance">
          Invoice 42, a long remittance text that wraps inside the value column while the terms keep their own width
        </Fact>
      </>
    ),
  },
} satisfies Meta<typeof FactList>

export default meta

type Story = StoryObj<typeof meta>

/** The terms take the width of the widest one; long values wrap in the rest. */
export const Default: Story = {}
