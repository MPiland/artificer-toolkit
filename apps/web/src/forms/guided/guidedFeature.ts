import type { FeatureDto } from '@artificer-toolkit/schema/features/feature'
import { hasAdvancedGrants, readBenefitRows, type BenefitKind } from './guidedBenefits'
import { isSimpleCharge } from './guidedCharge'
import { rehydrateGuidedSpell } from './guidedSimpleEffect.rehydrate'
import type { GuidedEffectIds } from './guidedSimpleEffect.types'

/** Whose sheet a feature lands on. It decides what Guided can promise to handle. */
export type GuidedFeatureHolder = 'character' | 'creature' | 'vehicle'

type CardCopy = { title: string; description: string }

export const GUIDED_FEATURE_HOLDERS: Record<
  GuidedFeatureHolder,
  {
    question: string
    /** Absent when the sheet applies no grant for this holder. */
    gives?: CardCopy
    getLabel: string
    benefitKinds: readonly BenefitKind[]
    play: CardCopy
  }
> = {
  character: {
    question: 'Should the character sheet handle any of it?',
    gives: {
      title: 'It gives them something',
      description: 'A skill, a sense, a spell or a bonus they always have.'
    },
    getLabel: 'What do they get?',
    benefitKinds: ['PROFICIENCY', 'SENSE', 'SPELL', 'BONUS'],
    play: {
      title: 'They use it in play',
      description: 'It heals, deals damage, moves or affects a creature.'
    }
  },
  creature: {
    question: 'Should the stat block handle any of it?',
    gives: { title: 'It gives the creature a spell', description: 'A spell it can cast.' },
    getLabel: 'What does it get?',
    benefitKinds: ['SPELL'],
    play: {
      title: 'The creature uses it in play',
      description: 'It heals, deals damage, moves or affects another creature.'
    }
  },
  vehicle: {
    question: 'Should the stat block handle any of it?',
    getLabel: 'What does it get?',
    benefitKinds: [],
    play: {
      title: 'It is used in play',
      description: 'It heals, deals damage, moves or affects a creature.'
    }
  }
}

export const GUIDED_USAGE_OPTIONS = [
  { value: 'TRAIT', label: 'No action' },
  { value: 'ACTION', label: 'Action' },
  { value: 'BONUS_ACTION', label: 'Bonus action' },
  { value: 'REACTION', label: 'Reaction' }
] as const satisfies readonly { value: NonNullable<FeatureDto['section']>; label: string }[]

const SUMMARY_EFFECT_IDS: GuidedEffectIds = {
  durationId: 'summary-duration',
  outcomeId: 'summary-outcome',
  savingThrowId: 'summary-save'
}

export function guidedUsage(section: FeatureDto['section']) {
  return GUIDED_USAGE_OPTIONS.find((option) => option.value === section)
}

export function hasAdvancedEffects(feature: FeatureDto): boolean {
  return Boolean(
    feature.effects?.length && !rehydrateGuidedSpell(feature.effects, SUMMARY_EFFECT_IDS)
  )
}

/** Whether the saved feature already holds something the "used in play" card edits. */
export function hasGuidedPlay(feature: FeatureDto): boolean {
  return Boolean(
    (feature.effects?.length && !hasAdvancedEffects(feature)) ||
    (feature.charges && isSimpleCharge(feature.charges)) ||
    (feature.section !== 'TRAIT' && guidedUsage(feature.section))
  )
}

/** Clears what the "used in play" card owns; Advanced mechanics stay. */
export function withoutGuidedPlay(feature: FeatureDto): Partial<FeatureDto> {
  return {
    effects: hasAdvancedEffects(feature) ? feature.effects : undefined,
    charges: feature.charges && !isSimpleCharge(feature.charges) ? feature.charges : undefined,
    section: guidedUsage(feature.section) ? 'TRAIT' : feature.section
  }
}

export function hasAdvancedMechanics(feature: FeatureDto, holder: GuidedFeatureHolder): boolean {
  return Boolean(
    hasAdvancedEffects(feature) ||
    hasAdvancedGrants(feature.grants, GUIDED_FEATURE_HOLDERS[holder].benefitKinds) ||
    (feature.charges && !isSimpleCharge(feature.charges)) ||
    (feature.section && !guidedUsage(feature.section)) ||
    feature.restrictions ||
    feature.options?.length ||
    feature.optionChoices?.length ||
    feature.details?.length
  )
}

export function guidedFeatureSummary(feature: FeatureDto, holder: GuidedFeatureHolder): string {
  const parts = [
    readBenefitRows(feature.grants, GUIDED_FEATURE_HOLDERS[holder].benefitKinds).length
      ? 'Gives something'
      : null,
    hasGuidedPlay(feature) ? 'Used in play' : null,
    hasAdvancedMechanics(feature, holder) ? 'Has Advanced details' : null
  ].filter(Boolean)
  return [
    ...(parts.length ? parts : ['Description only']),
    ...(feature.label.trim() ? [] : ['Name required'])
  ].join(' · ')
}
