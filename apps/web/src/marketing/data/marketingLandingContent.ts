import { marketingHeroVariants } from './marketingContent'

/** Copy for the landing page layout (comp F). The hero capture and title are the shared homebrew hero. */
export const landingHero = {
  ...marketingHeroVariants.homebrew,
  titleLines: ['Build your own subclasses, spells and monsters,', 'then play them with any group.'],
  riskReversal: 'Free plan. No credit card. Cancel anytime.',
  primaryCta: 'Start building free'
} as const

export const landingTagline =
  'Your character builder, your virtual tabletop and the place you find players are the same app.'

export const landingSteps = [
  {
    id: 'build',
    title: 'Build',
    copy: 'Write spells, classes, races and creatures next to the core rules, and build your characters.'
  },
  {
    id: 'find',
    title: 'Find',
    copy: 'List your table with its schedule and open seats, or apply to one on the Social Hub.'
  },
  {
    id: 'play',
    title: 'Play',
    copy: 'Run the scene map, turn order and character sheets together on the live table.'
  }
] as const

export const landingBenefits = [
  { lead: 'Your homebrew travels.', detail: 'Share it into any campaign you join.' },
  { lead: 'Rules that run.', detail: 'A spell you wrote resolves the way you wrote it.' },
  {
    lead: 'Players anywhere.',
    detail: 'Games run online, so your group can be anywhere.'
  },
  { lead: 'One library.', detail: 'What you build in the builder shows up at the table.' }
] as const

export const landingImport = {
  title: 'Bring what you already made',
  copy: 'Import your characters from D&D Beyond with a character sheet link, or from Foundry with an actor export file, then keep building here.',
  details: [
    'A D&D Beyond import also brings the homebrew spells, feats and equipment attached to that character, and you choose whether each arrives ready to use or as a draft.',
    'A Foundry import brings the character only.',
    'Features and automation from either tool are not carried over, so review each character after you import it.'
  ]
} as const

export const landingPhone = {
  title: 'Build and find from your phone',
  copy: 'Character building, homebrew authoring and the Social Hub work on a phone. The live table needs a large tablet or a computer.',
  images: [
    {
      src: '/marketing/spell-builder-phone.webp',
      alt: 'The spell editor on a phone, open on the Emberburst draft.',
      width: 780,
      height: 1688
    },
    {
      src: '/marketing/social-hub-phone.webp',
      alt: 'The Social Hub on a phone, showing the open Ashen Road listing with its schedule and one seat open.',
      width: 780,
      height: 1688
    }
  ]
} as const

export const landingFaq = [
  {
    question: 'What is Artificer Toolkit?',
    answer:
      'A character builder, homebrew editor, group finder and live virtual table for tabletop RPGs, in one app.'
  },
  {
    question: 'Can I bring my existing characters and homebrew?',
    answer:
      'Characters, yes. Import from D&D Beyond with a character sheet link, or from Foundry with an actor export file. A D&D Beyond import also brings the homebrew spells, feats and equipment attached to that character. A Foundry import brings the character only.'
  },
  {
    question: "Can I use my homebrew in someone else's campaign?",
    answer: 'Yes. When you join a campaign, you can share your homebrew with it.'
  },
  {
    question: 'Who can see my homebrew?',
    answer: 'Only you, until you share it into a campaign.'
  },
  {
    question: 'Do I need to install anything?',
    answer: 'No. It runs in your browser.'
  },
  {
    question: 'What device should I use?',
    answer: 'The live table works best on a large tablet or a computer.'
  },
  {
    question: 'How do I find a group?',
    answer: 'Browse Social Hub listings and apply, or list your own table.'
  },
  {
    question: 'Can I use it on my phone?',
    answer:
      'Yes, for building characters and homebrew and for the Social Hub. The live table works best on a large tablet or a computer.'
  },
  {
    question: 'How much does it cost?',
    answer: "There's a free plan, and you don't need a credit card to sign up."
  }
] as const

export const landingFinal = { secondaryCta: 'Browse open tables' } as const

export const landingSeo = {
  title: 'Artificer Toolkit: build homebrew, find a group, play online',
  description:
    'Build characters and homebrew, find a group on the Social Hub, and play on a live table that runs your rules.'
} as const
