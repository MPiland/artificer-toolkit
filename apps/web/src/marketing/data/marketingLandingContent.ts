/** A real capture of the app. The sizes are the capture's own pixels, so the page reserves its space. */
type LandingImage = { src: string; alt: string; width: number; height: number }

// The marketing captures are shot at twice the pixel density (see saveMarketingCapture).
const desktopImage = (
  name: string,
  alt: string,
  size = { width: 2560, height: 1600 }
): LandingImage => ({ src: `/marketing/${name}.webp`, alt, ...size })
const phoneImage = (name: string, alt: string): LandingImage => ({
  src: `/marketing/${name}.webp`,
  alt,
  width: 780,
  height: 1688
})

const riskReversal = 'Free plan. No credit card. Cancel anytime.'
const primaryCta = 'Start forging free'

export const landingHero = {
  titleLines: ['Build what you imagine,', 'then bring it to the table.'],
  riskReversal,
  primaryCta,
  image: {
    src: '/marketing/hero-table.webp',
    alt: 'A forest clearing on the live table with a stream and a bridge. Two heroes face a wolf and three goblins, each shown as a token on the map.',
    width: 2844,
    height: 1644
  }
} as const

export const landingPhone = {
  title: 'Build on your phone and use it on your desktop',
  copy: 'Start a spell on your phone. It is waiting on your desktop when you sit down.',
  phone: phoneImage(
    'spell-builder-phone',
    'The spell editor on a phone, open on the Emberburst draft inside the app.'
  ),
  desktop: desktopImage(
    'spell-detail-desktop',
    'The Emberburst spell page on a desktop, showing its level, school, range and damage.'
  )
} as const

export const landingTagline =
  'Your character builder, your virtual tabletop and the place you find players are the same app.'

/** The grid and the sections below it share their order and ids. */
export const landingFeatures = [
  {
    id: 'homebrew',
    title: 'Homebrew',
    blurb: 'Write your own spells, subclasses, races, items and creatures, and use them in play.',
    heading: 'Write the spell, the subclass or the monster',
    body: 'Build it once in the editor, then drop it into a campaign and use it at the table. It sits beside your characters, ready to play.',
    phone: phoneImage(
      'spell-detail-phone',
      'The Emberburst spell page on a phone, inside the app.'
    ),
    desktop: desktopImage(
      'spell-builder-desktop',
      'The spell editor on a desktop, open on the Emberburst draft.'
    )
  },
  {
    id: 'social-hub',
    title: 'Social Hub',
    blurb: 'List your table with its schedule and open seats, or find a group to join.',
    heading: 'Find your table, or fill your seats',
    body: 'Post your game with its schedule and open seats. To play, browse the listings and apply to a group that fits your week.',
    phone: phoneImage(
      'social-hub-phone',
      'The Social Hub on a phone, showing the open Ashen Road listing with its schedule and one seat open.'
    ),
    desktop: desktopImage(
      'social-hub-desktop',
      'The Social Hub on a desktop, showing the Ashen Road listing with its schedule and one seat open.'
    )
  },
  {
    id: 'virtual-tabletop',
    title: 'Virtual tabletop',
    blurb: 'Run scenes with maps, tokens, fog and lighting.',
    heading: 'Run your scene on a shared map',
    body: 'Maps, tokens, fog and lighting on one table. Everyone sees the scene change as you play.',
    desktop: desktopImage(
      'live-table',
      'The live table showing the Ashen Road scene: a forest map with party and enemy tokens.',
      { width: 2528, height: 1448 }
    )
  },
  {
    id: 'encounters',
    title: 'Encounters',
    blurb: 'Turn order, attacks, saves and conditions, resolved by the rules as you play.',
    heading: 'Initiative, attacks and saves, handled',
    body: 'The turn order tracks whose go it is. Attacks, saves and conditions resolve by the rules while you play.',
    desktop: desktopImage(
      'encounter-turn-order',
      'The turn order panel open over the live table, listing the goblins, Bryn, the wolf and Ember with their hit points, and the goblin whose turn it is.'
    )
  },
  {
    id: 'chat',
    title: 'Chat',
    blurb: 'Talk and roll with your group inside the campaign.',
    heading: 'Talk and roll without leaving the table',
    body: 'Table chat and dice rolls live inside the campaign.',
    desktop: desktopImage(
      'chat-desktop',
      'The campaign chat drawer open over the Ashen Road campaign page, with a few messages from the GM and two players.'
    )
  },
  {
    id: 'campaigns',
    title: 'Campaigns and session notes',
    blurb: 'Keep your party, shared homebrew and session notes in one place.',
    heading: 'Keep the whole campaign together',
    body: 'Your party, the homebrew you share and your notes sit on the campaign page, ready between sessions.',
    phone: phoneImage(
      'notes-phone',
      'The campaign notes on a phone, listing shared notes for the Ashen Road campaign.'
    ),
    desktop: desktopImage(
      'notes-desktop',
      'The campaign notes on a desktop, listing shared notes for the Ashen Road campaign.'
    )
  }
] as const

export const landingFaq = [
  {
    question: 'Is it free?',
    answer: 'There is a free plan, and you do not need a credit card to sign up.'
  },
  {
    question: 'Can I use it on my phone?',
    answer:
      'Yes, for building characters and homebrew, for the Social Hub and for campaign notes. The live table works best on a large tablet or a computer.'
  }
] as const

export const landingFinal = {
  title: 'Join now for free and start forging',
  primaryCta,
  riskReversal
} as const

export const landingSeo = {
  title: 'Artificer Toolkit: build homebrew, find a group, play online',
  description:
    'Build characters and homebrew, find a group on the Social Hub, and play on a live table that runs your rules.'
} as const
