import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { CharacterSheetPage } from '#domains/characters'
import {
  addsMulticlassHitDice,
  rollsHitDice,
  sheetRouter
} from '#domains/characters/sheet/stories/characterSheetBackendStory'
import { Route } from '#routes/_authed/characters/$characterPublicId/$characterSlug/index'
import { STORY_CHARACTERS } from '../../../../apis/tests/developmentReviewDataScenarios'
import { MarketingAppFrame } from './MarketingAppFrame'

// The seeded story Characters' Sheets inside the app shell (D218, D221). The rest dialog's roll is
// a spied write.
const meta = {
  title: 'Guest/Marketing/Product captures',
  parameters: {
    layout: 'fullscreen',
    tanstack: { router: sheetRouter(STORY_CHARACTERS.caster) }
  },
  render: () => <CharacterSheetCapture />
} satisfies Meta<typeof Route>

export default meta

type Story = StoryObj<typeof Route>

/** The Sheet route inside the app shell, as the signed-in player sees it. */
function CharacterSheetCapture() {
  return (
    <MarketingAppFrame email='player@example.test'>
      <CharacterSheetPage />
    </MarketingAppFrame>
  )
}

const shortRest: Story = {
  parameters: { tanstack: { router: sheetRouter(STORY_CHARACTERS.multiclass) } },
  play: async ({ canvasElement }) => {
    await addsMulticlassHitDice(canvasElement)
  }
}

export const CharacterSheetShortRest: Story = shortRest

export const CharacterSheetShortRestMobile: Story = {
  ...shortRest,
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { ...shortRest.parameters, viewport: { defaultViewport: 'mobile1' } }
}

export const CharacterSheetShortRestRolled: Story = {
  ...shortRest,
  play: async ({ canvasElement }) => {
    const dialog = await addsMulticlassHitDice(canvasElement)
    await rollsHitDice(dialog, '1d10 + 1d6 + 2', 'Short rest hit dice')
  }
}
