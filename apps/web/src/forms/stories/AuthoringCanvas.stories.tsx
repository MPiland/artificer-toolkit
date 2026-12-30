import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { mocked } from 'storybook/test'
import { useConvex } from 'convex/react'
import { authoredFormFactories } from '#forms/factories/authoredFormFactories'
import { barbarian } from '@artificer-toolkit/source-data/srd/classes/barbarian.js'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { guidingBolt } from '@artificer-toolkit/source-data/srd/spells/guiding-bolt.js'
import { holdPerson } from '@artificer-toolkit/source-data/srd/spells/hold-person.js'
import { conditionTypeId } from '@artificer-toolkit/source-data/srd/spells/shared.js'
import type { SpellAuthored } from '@artificer-toolkit/shared/authored'
import { EFFECT_KIND, PATH_CODE } from '@artificer-toolkit/shared/core'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'

const meta = {
  title: 'Forms/Authoring canvas',
  component: AuthoringCanvasHarness,
  parameters: { layout: 'fullscreen' },
  beforeEach: () => {
    mocked(useConvex).mockReturnValue(
      fixtureNodeRuntimeClient as unknown as ReturnType<typeof useConvex>
    )
  }
} satisfies Meta<typeof AuthoringCanvasHarness>

export default meta

type Story = StoryObj<typeof meta>

export const Fireball: Story = {
  args: { initialValues: fireball as unknown as Record<string, unknown> }
}

export const NewSpell: Story = {
  args: {
    initialValues: authoredFormFactories.spell.createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as Record<string, unknown>
  }
}

export const GuidingBolt: Story = {
  args: { initialValues: guidingBolt as unknown as Record<string, unknown> }
}

/** A class, whose features are a list the author arranges. */
export const Barbarian: Story = {
  args: {
    initialValues: barbarian as unknown as Record<string, unknown>,
    mapId: 'class',
    rootKindLabel: 'Class'
  }
}

/** Damage and one condition that lasts a minute: the duration belongs to the condition alone. */
export const DamageAndTimedCondition: Story = {
  args: { initialValues: withFailedSaveCondition(fireball, holdPerson) }
}

/** Two conditions of one result: their duration covers both, so it has a box of its own. */
export const SharedSettings: Story = {
  args: { initialValues: withFailedSaveCondition(holdPerson, holdPerson) }
}

/** The spell with a second condition on its failed save, timed as Hold Person is. */
function withFailedSaveCondition(spell: SpellAuthored, timed: SpellAuthored) {
  const copy = structuredClone(spell)
  const block = copy.effects![0]!.paths!.find(
    (path) => 'pathCode' in path && path.pathCode === PATH_CODE.ON_SAVE_FAIL
  )!
  if (block.selectionKind === 'FIXED') {
    const result = block.results[0]!
    const [first] = timed.effects![0]!.paths!
    result.resultKind = 'SEQUENCE'
    result.duration = first!.selectionKind === 'FIXED' ? first!.results[0]!.duration : undefined
    result.outcomes.push({
      id: '00000000-0000-4000-8000-000000000001',
      effectKind: EFFECT_KIND.CONDITION,
      conditionId: conditionTypeId('PRONE')
    })
  }
  return copy as unknown as Record<string, unknown>
}
