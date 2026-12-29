import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { mocked } from 'storybook/test'
import { useConvex } from 'convex/react'
import { authoredFormFactories } from '#forms/factories/authoredFormFactories'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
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
