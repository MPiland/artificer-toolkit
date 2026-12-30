import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { useMemo } from 'react'
import type { RollResultDto } from '@artificer-toolkit/schema/api/rolls'
import { addedAdvantageRoll, cancelledAdvantageRoll } from './adjustedRoll.fixtures'
import { DiceRollPresentation } from './DiceRollPresentation'

const meta = {
  title: 'Dice/Roll mode change',
  component: DiceRollPresentation,
  args: { onRollRevealed: () => undefined },
  decorators: [
    (Story) => (
      <div style={{ height: 240, position: 'relative' }}>
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof DiceRollPresentation>

export default meta
type Story = StoryObj<typeof meta>

/** A fresh roll id per mount, so each load of the story plays the arrival animation once. */
function useArrivingRoll(create: (id: string) => ReturnType<typeof cancelledAdvantageRoll>) {
  return useMemo(() => create(crypto.randomUUID()), [create])
}

/** The ✕ draws over the cancelled die; with reduced motion the settled result shows at once. */
export const CancelledDie: Story = {
  render: (args) => (
    <DiceRollPresentation {...args} roll={useArrivingRoll(cancelledAdvantageRoll)} />
  )
}

/** The added die rolls in after the mode change. */
export const AddedDie: Story = {
  render: (args) => <DiceRollPresentation {...args} roll={useArrivingRoll(addedAdvantageRoll)} />
}

const EVERY_DIE = [
  [4, 3],
  [6, 6],
  [8, 5],
  [10, 9],
  [12, 11],
  [20, 20],
  [100, 47]
] as const

function rollEveryDie(id: string): RollResultDto {
  const total = EVERY_DIE.reduce((sum, [, value]) => sum + value, 0)
  return {
    id,
    normalizedExpression: EVERY_DIE.map(([die]) => `1d${die}`).join('+'),
    evidence: {
      terms: EVERY_DIE.map(([die, value]) => ({ count: 1, die, rolls: [value], subtotal: value })),
      modifier: 0,
      mode: 'NORMAL',
      keep: 'FIRST',
      subtotal: total,
      transform: { kind: 'NONE' },
      total
    }
  }
}

/** One of each die, to judge a dice style across the whole set. The d100 brings its ones die. */
export const EveryDie: Story = {
  decorators: [
    (Story) => (
      <div style={{ height: 560, position: 'relative' }}>
        <Story />
      </div>
    )
  ],
  render: (args) => {
    const roll = useMemo(() => rollEveryDie(crypto.randomUUID()), [])
    return <DiceRollPresentation {...args} roll={roll} />
  }
}
