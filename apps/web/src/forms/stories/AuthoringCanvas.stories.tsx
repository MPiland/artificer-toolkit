import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { mocked } from 'storybook/test'
import { useConvex } from 'convex/react'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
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
