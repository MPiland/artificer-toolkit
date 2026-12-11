import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { Route } from '#routes/_authed/spells/$spellPublicId/$spellSlug/edit'
import { Route as DetailRoute } from '#routes/_authed/spells/$spellPublicId/$spellSlug/index'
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
import { MarketingRouteFrame } from './MarketingAppFrame'
import { marketingGmEmail } from './marketingAccounts'
import { saveMarketingCapture } from './saveMarketingCapture'

// The marketing captures of the homebrew spell: the editor on a phone and the detail page on a
// desktop, both on the marketing GM's own spell (D218, D221).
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

/** The editor on a phone, inside the app shell. */
export const SpellDraftPhone: StoryObj<typeof Route> = {
  render: () => <MarketingRouteFrame email={marketingGmEmail} route={Route} />,
  play: async ({ canvasElement }) => {
    await findSeededAuthoringRecord(canvasElement, ownedDraft.label)
    await expectOwnedDraftAuthoringRoute(canvasElement, ownedDraft.label)
    await saveMarketingCapture('spell-builder-phone', { width: 390, height: 844 })
  }
}

/** The editor on a desktop, inside the app shell. */
export const SpellDraftDesktop: StoryObj<typeof Route> = {
  ...SpellDraftPhone,
  play: async ({ canvasElement }) => {
    await findSeededAuthoringRecord(canvasElement, ownedDraft.label)
    await expectOwnedDraftAuthoringRoute(canvasElement, ownedDraft.label)
    await saveMarketingCapture('spell-builder-desktop', { width: 1280, height: 800 })
  }
}

const spellDetail: StoryObj<typeof DetailRoute> = {
  parameters: {
    tanstack: {
      router: {
        route: DetailRoute,
        path: '/spells/$spellPublicId/$spellSlug/' as const,
        params: buildSpellRouteParams(ownedDraft.subjectId, ownedDraft.label)
      }
    }
  },
  render: () => <MarketingRouteFrame email={marketingGmEmail} route={DetailRoute} />
}

/** The same spell's detail page on a desktop, inside the app shell. */
export const SpellDetailDesktop: StoryObj<typeof DetailRoute> = {
  ...spellDetail,
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: ownedDraft.label }, { timeout: 15_000 })
    await saveMarketingCapture('spell-detail-desktop', { width: 1280, height: 800 })
  }
}

/** The same page on a phone, inside the app shell. */
export const SpellDetailPhone: StoryObj<typeof DetailRoute> = {
  ...spellDetail,
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: ownedDraft.label }, { timeout: 15_000 })
    await saveMarketingCapture('spell-detail-phone', { width: 390, height: 844 })
  }
}
