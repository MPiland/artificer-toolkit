import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { useState } from 'react'
import { HITPOINT_CALCULATION_METHOD_CODE } from '@artificer-toolkit/shared/core'
import { CharacterHitpointProgression } from './CharacterHitpointProgression'
import { createHitpointProgressionFixture } from './hitpointProgression.fixtures'

type StoryArgs = {
  classes: { classId: string; classLevel: number }[]
  manual: boolean
  readOnly: boolean
}

const meta = {
  title: 'Domains/Characters/Builder/Hit point summary',
  args: {
    classes: [{ classId: 'class-fighter', classLevel: 2 }],
    manual: false,
    readOnly: false
  },
  render: function HitpointSummary({ classes, manual, readOnly }) {
    const fixture = createHitpointProgressionFixture({
      classes,
      method: manual
        ? HITPOINT_CALCULATION_METHOD_CODE.MANUAL
        : HITPOINT_CALCULATION_METHOD_CODE.FIXED
    })
    const [rows, setRows] = useState(fixture.rows)

    return (
      <div style={{ maxWidth: 760 }}>
        <CharacterHitpointProgression
          {...fixture}
          readOnly={readOnly}
          rows={rows}
          onChange={setRows}
        />
      </div>
    )
  }
} satisfies Meta<StoryArgs>

export default meta
type Story = StoryObj<typeof meta>

/** Fixed hit points: level 1 takes the die maximum, later levels the average. */
export const Fixed: Story = {}

/** Manual hit points: later levels take an entered hit-die roll. */
export const Manual: Story = { args: { manual: true } }

/** A multiclass Character keeps its character level beside each class level. */
export const Multiclass: Story = {
  args: {
    classes: [
      { classId: 'class-fighter', classLevel: 2 },
      { classId: 'class-wizard', classLevel: 1 }
    ],
    manual: true
  }
}
