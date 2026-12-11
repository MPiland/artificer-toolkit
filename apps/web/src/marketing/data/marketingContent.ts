import {
  ENTITLEMENT_LIMITS,
  ENTITLEMENT_PRICING
} from '@artificer-toolkit/shared/account/entitlements'

const marketingPricingEnabled = false

const pricingNavigation = marketingPricingEnabled
  ? ([{ label: 'Pricing', href: '#pricing' }] as const)
  : []

const marketingNavigation = [
  { label: 'Features', href: '#features' },
  ...pricingNavigation,
  { label: 'Sign in', href: '/sign-in' }
] as const

export function getMarketingNavigation(publicSignUpEnabled: boolean) {
  return publicSignUpEnabled
    ? marketingNavigation
    : marketingNavigation.filter((item) => item.href !== '#pricing')
}

type MarketingSectionHash = '#features' | '#pricing'

export function isMarketingSectionEnabled(hash: MarketingSectionHash) {
  return marketingNavigation.some((item) => item.href === hash)
}

export const marketingHeroVariants = {
  homebrew: {
    title: 'Build your own subclasses, spells and monsters, then play them with any group.',
    copy: 'Artificer Toolkit is a homebrew builder, character sheet, group finder and virtual tabletop in one app.',
    image: {
      src: '/marketing/live-table.webp',
      alt: 'The live table in the Artificer Toolkit app: a forest clearing with a stream and bridge, a party of two and goblins and a wolf as tokens, and the GM controls above the map.',
      width: 1920,
      height: 1222
    }
  },
  spells: {
    title: 'The spells you write come with you to every campaign you join.',
    copy: 'Build characters and homebrew in your library, then bring them to the table.',
    image: {
      src: '/marketing/sheet-spells.webp',
      alt: "The Spells tab of Ember's Character Sheet, listing the homebrew spell Emberburst beside Shield, with spell slots by level.",
      width: 1920,
      height: 1200
    }
  }
} as const

export type MarketingHeroVariant = keyof typeof marketingHeroVariants

export const marketingBand =
  'Your character builder, your virtual tabletop and the place you find players are the same app, so what you build in one shows up in the others.'

export const marketingPillars = [
  {
    id: 'build',
    title: 'Write your own spells, classes, races and creatures.',
    copy: "Homebrew sits next to the core rules in your library. Start a draft, edit it until it plays the way you want, and activate it when it's ready. Your characters are built here too.",
    image: {
      src: '/marketing/spell-builder.webp',
      alt: 'The spell editor open on a homebrew draft of Emberburst, with the finished spell shown beside the form.',
      width: 1920,
      height: 1200
    }
  },
  {
    id: 'find',
    title: 'Find a group on the Social Hub.',
    copy: 'List your table with its schedule and open seats, or browse listings and apply to join one. Games run online, so your group can be anywhere. When you join a campaign, you can share your homebrew with it.',
    image: {
      src: '/marketing/social-hub.webp',
      alt: 'A Social Hub listing for The Ashen Road, showing that it is open, plays online, has one seat open and meets on a schedule.',
      width: 1600,
      height: 756
    }
  },
  {
    id: 'play',
    title: 'Play on a live table that uses your rules.',
    copy: 'The live table shows the scene map, turn order and character sheets together. A spell you wrote resolves the way you wrote it. It works best on a large tablet or a computer.',
    image: {
      src: '/marketing/encounter-turn-order.webp',
      alt: 'The turn order panel open over the live table, listing the goblins, Bryn, the Wolf whose turn it is, and Ember, with Previous turn and Next turn buttons.',
      width: 1920,
      height: 1080
    }
  }
] as const

export const marketingThread = {
  title: 'One spell, from your library to the table.',
  steps: ['Written', "On Ember's sheet", 'Shared with the campaign', 'Cast in play']
} as const

export const marketingAudiences = [
  {
    title: 'For players',
    copy: 'Build the character you have in mind with your own spells, then find a group with an open seat.'
  },
  {
    title: 'For GMs',
    copy: 'Build your setting and list your table on the Social Hub. Your sessions can use your homebrew and anything your players share.'
  }
] as const

export const marketingClosingTitle = 'Build your world and play in it.'

const free = ENTITLEMENT_LIMITS.FREE
const gm = ENTITLEMENT_LIMITS.GM
const proGm = ENTITLEMENT_LIMITS.PRO_GM
const monthlyPrice = (cents: number) => `$${(cents / 100).toFixed(2)}`

export const pricingPlans = [
  {
    name: 'Free',
    price: '$0',
    cadence: 'forever',
    description: 'Build Characters and homebrew, and host your first table.',
    cta: 'Get started for free',
    href: '/sign-up',
    featured: false,
    features: [
      `Up to ${free.personalCharacters} Characters and ${free.homebrewRoots} homebrew roots`,
      `${free.activeHostedCampaigns} hosted Campaign with ${free.playerSeatsPerCampaign} player seats`,
      `${free.campaignEntriesPerCampaign} entries and ${free.scenesPerCampaign} Scenes per Campaign`,
      '100 MB of media storage'
    ]
  },
  {
    name: 'Player',
    price: monthlyPrice(ENTITLEMENT_PRICING.PLAYER.monthlyPriceCents),
    cadence: '/month',
    description: 'Unlimited Characters and homebrew for players who build.',
    cta: 'Choose Player',
    href: '/sign-up',
    featured: false,
    features: [
      'Everything in Free',
      'Unlimited Characters and homebrew',
      '1 GB of media storage',
      'Join any number of Campaigns'
    ]
  },
  {
    name: 'GM',
    price: monthlyPrice(ENTITLEMENT_PRICING.GM.monthlyPriceCents),
    cadence: '/month',
    description: 'Room to run several tables and build whole worlds.',
    cta: 'Choose GM',
    href: '/sign-up',
    featured: true,
    features: [
      'Everything in Player',
      `${gm.activeHostedCampaigns} hosted Campaigns with ${gm.playerSeatsPerCampaign} seats each`,
      'Unlimited Campaign entries, Scenes and saved Encounters',
      '5 GB of media storage',
      `Paid tables with a ${gm.platformFeeBasisPoints / 100}% platform fee`
    ]
  },
  {
    name: 'Pro GM',
    price: monthlyPrice(ENTITLEMENT_PRICING.PRO_GM.monthlyPriceCents),
    cadence: '/month',
    description: 'For professional GMs who run paid tables.',
    cta: 'Choose Pro GM',
    href: '/sign-up',
    featured: false,
    features: [
      'Everything in GM',
      `${proGm.activeHostedCampaigns} hosted Campaigns`,
      '25 GB of media storage',
      `Paid tables with a ${proGm.platformFeeBasisPoints / 100}% platform fee`
    ]
  }
] as const
