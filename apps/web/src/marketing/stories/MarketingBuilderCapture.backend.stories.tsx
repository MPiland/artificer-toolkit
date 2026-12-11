import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { Route } from '#routes/_authed/spells/$spellPublicId/$spellSlug/edit'
import { buildSpellRouteParams } from '#app/routing/authoredRouteParams'
import {
  authoringDesktopViewport,
  expectOwnedDraftAuthoringRoute,
  findSeededAuthoringRecord
} from '#domains/authoredRouteStory.play'
import {
  MARKETING_HOMEBREW_SPELL as ownedDraft,
  type StoryAccountKey
} from '../../../../apis/tests/developmentReviewDataScenarios'
import { saveMarketingCapture } from './saveMarketingCapture'

// The marketing capture of the homebrew spell editor on the marketing GM's own draft (D218, D221).
const meta = {
  title: 'Guest/Marketing/Product captures/Spell builder',
  globals: authoringDesktopViewport.globals,
  parameters: {
    layout: 'fullscreen',
    storyAccount: 'marketingGm' satisfies StoryAccountKey,
    viewport: { options: authoringDesktopViewport.options },
    tanstack: {
      router: {
        route: Route,
        path: '/spells/$spellPublicId/$spellSlug/edit' as const,
        params: buildSpellRouteParams(ownedDraft.subjectId, ownedDraft.label)
      }
    }
  }
} satisfies Meta<typeof Route>

export default meta

export const SpellDraft: StoryObj<typeof Route> = {
  play: async ({ canvasElement }) => {
    await findSeededAuthoringRecord(canvasElement, ownedDraft.label)
    await expectOwnedDraftAuthoringRoute(canvasElement, ownedDraft.label)
    await saveMarketingCapture('spell-builder')
  }
}

export const SpellDraftPhone: StoryObj<typeof Route> = {
  play: async ({ canvasElement }) => {
    await findSeededAuthoringRecord(canvasElement, ownedDraft.label)
    await expectOwnedDraftAuthoringRoute(canvasElement, ownedDraft.label)
    await saveMarketingCapture('spell-builder-phone', { width: 390, height: 844 })
  }
}
