import { marketingHeroVariants } from './marketingContent'

/** Copy for the landing page layout (comp F). The hero capture and title are the shared homebrew hero. */
export const landingHero = {
  ...marketingHeroVariants.homebrew,
  titleLines: ['Bring your homebrew', 'to any table.'],
  proofLine: 'Includes the full 5e SRD.',
  primaryCta: 'Start building free'
} as const

export const landingTagline =
  'Your character builder, your virtual tabletop and the place you find players are the same app.'

export const landingSteps = [
  {
    id: 'build',
    title: 'Build',
    copy: 'Write spells, classes, races and creatures next to the SRD, and build your characters.'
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

export const landingProof = {
  title: 'What people say',
  testimonials: ['{{testimonial}}', '{{testimonial}}']
} as const

export const landingFaq = [
  {
    question: 'What is Artificer Toolkit?',
    answer:
      'A character builder, homebrew editor, group finder and live virtual table for tabletop RPGs, in one app.'
  },
  { question: 'Which rules does it include?', answer: 'The 5e SRD.' },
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
  { question: 'How much does it cost?', answer: '{{pricing}}' }
] as const

export const landingFinal = {
  riskReversal: '{{risk_reversal}}',
  secondaryCta: 'Browse open tables'
} as const

export const landingSeo = {
  title: 'Artificer Toolkit: build homebrew, find a group, play online',
  description:
    'Build characters and homebrew, find a group on the Social Hub, and play on a live table that runs your rules.'
} as const
