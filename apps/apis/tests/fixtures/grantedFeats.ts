import type { FeatAuthoredDto } from '@artificer-toolkit/schema/subjects/feat'
import type { FeatGrantDto } from '@artificer-toolkit/schema/grants/feat'
import { SRD_SKILLS, srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

/** Grants these feats automatically. */
const automaticFeats = (...featIds: string[]): FeatGrantDto => ({
  id: crypto.randomUUID(),
  grantKind: 'FEAT_GRANT',
  selectionKind: 'GRANTED',
  scalingKind: 'NONE',
  authoringModeKind: 'SELECTED',
  featIds,
  order: 0
})

/** A level 1 feature that grants these feats automatically. */
export const featTraining = (...featIds: string[]) => ({
  id: crypto.randomUUID(),
  label: 'Feat Training',
  description: 'You gain a feat.',
  availableAtLevel: 1,
  order: 0,
  grants: { feats: [automaticFeats(...featIds)] }
})

const proficiency = {
  id: crypto.randomUUID(),
  grantKind: 'PROFICIENCY_GRANT' as const,
  scalingKind: 'NONE' as const,
  level: 'FULL' as const,
  order: 0
}

/** A homebrew feat that makes its holder proficient in this skill. */
export const skillFeat = (userId: string, skill: (typeof SRD_SKILLS)[number]): FeatAuthoredDto => ({
  id: crypto.randomUUID(),
  label: `${skill.label} Adept`,
  description: '',
  userId,
  systemId: srdSystemRecord.id,
  grants: {
    proficiencies: [
      {
        ...proficiency,
        proficiencyKind: 'SKILL',
        selectionKind: 'GRANTED',
        authoringModeKind: 'SELECTED',
        skillIds: [skill.id]
      }
    ]
  }
})

/** A homebrew feat that grants other feats and lets the player choose any one tool. */
export const mentorFeat = (userId: string, ...featIds: string[]): FeatAuthoredDto => ({
  id: crypto.randomUUID(),
  label: 'Mentor',
  description: '',
  userId,
  systemId: srdSystemRecord.id,
  grants: {
    feats: [automaticFeats(...featIds)],
    proficiencies: [
      {
        ...proficiency,
        proficiencyKind: 'EQUIPMENT',
        selectionKind: 'CHOSEN',
        count: 1,
        selectionDuplicatePolicy: 'UNIQUE',
        authoringModeKind: 'ALL',
        category: 'TOOL'
      }
    ]
  }
})
