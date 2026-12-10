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

export const marketingShowcases = [
  {
    id: 'sheet',
    title: 'The sheet is built from your choices',
    copy: 'Build a character in guided steps, then play from the sheet. Spells, actions, resources and inventory come from what you picked, so there is nothing to copy over.',
    points: [
      'Spell slots and prepared spells sit beside the spell list',
      'A multiclass character gets one combined action list and its own hit dice',
      'The rest dialog rolls your hit dice for you'
    ],
    image: {
      src: '/marketing/sheet-spells.webp',
      alt: "The Spells tab of a caster's Character Sheet inside the Artificer Toolkit app.",
      width: 1440,
      height: 900
    }
  },
  {
    id: 'encounters',
    title: 'Prepare the fight before the session',
    copy: 'Build an Encounter from the creatures in your Library and leave it ready. When the session starts you run it from the same screen, and the table keeps turn order, health and conditions for you.',
    points: [
      'Prepared Encounters wait in the Session workspace until you start them',
      'Each creature carries its own health and conditions',
      'Players take their own turns and make their own choices'
    ],
    image: {
      src: '/marketing/encounter-prepared.webp',
      alt: "A prepared Encounter in a Campaign's Session workspace.",
      width: 1440,
      height: 900
    }
  },
  {
    id: 'homebrew',
    title: 'Homebrew that sits next to the SRD',
    copy: 'Write spells, classes, races, backgrounds, feats, equipment, creatures and vehicles one section at a time. Save a draft, review it, and activate it when it is ready. Active homebrew shows up in the Builder beside the SRD options.',
    points: [
      'SRD entries are read-only, and you can copy any of them into your own draft',
      'Editing a draft never changes the active version players are using',
      'A creature you activate can go into an Encounter'
    ],
    image: {
      src: '/marketing/spell-builder.webp',
      alt: 'The spell editor open on a homebrew draft.',
      width: 1440,
      height: 900
    }
  }
] as const

export const marketingExtras = [
  {
    title: 'Campaigns',
    copy: 'Keep the party, notes, announcements, Sessions and inventory in one place.'
  },
  {
    title: 'Live table',
    copy: 'Scenes with tokens, fog and lighting for a live table on a large tablet or a computer.'
  },
  {
    title: 'Social Hub',
    copy: "List your table, or apply to someone else's."
  }
] as const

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
