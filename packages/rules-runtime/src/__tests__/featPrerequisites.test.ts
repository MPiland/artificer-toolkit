import type { FacetAuthored } from '@artificer-toolkit/shared/authored'
import { describePrerequisiteGroups } from '@artificer-toolkit/shared/core'
import type { CharacterAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { grappler } from '@artificer-toolkit/source-data/srd/feats/grappler.js'
import { srdFeats } from '@artificer-toolkit/source-data/srd/feats/index.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'
import { prepareCharacterBuilderFromContext } from '../character/builderPreparation.js'
import {
  assembleCharacterBuilderContext,
  prepareCharacterRuleContext
} from '../character/contextPreparation.js'
import { createSnapshotReaders } from '../character/snapshotReaders.js'
import { readyFighterFixture, scopeObjects, system } from '../testing/characterContextFixtures.js'
import { testUuid } from '../testing/dnd5eSrdEncounter.js'
import { sampleFacet } from '../testing/facetConditionSamples.js'

const skilled = {
  ...grappler,
  id: testUuid(0xfe01),
  label: 'Skilled Hand',
  features: [],
  prerequisites: sampleFacet('CHARACTER', 'SKILL_PROFICIENCY') as FacetAuthored<'CHARACTER'>
}
const caster = {
  ...grappler,
  id: testUuid(0xfe02),
  label: 'War Caster',
  features: [],
  prerequisites: sampleFacet('CHARACTER', 'CAN_CAST_SPELL') as FacetAuthored<'CHARACTER'>
}
const open = {
  ...grappler,
  id: testUuid(0xfe03),
  label: 'Open Feat',
  features: [],
  prerequisites: undefined
}
const feats = [grappler, skilled, caster, open]

/** The Builder's reconciled Character and resolution, with every readable feat on offer. */
async function prepare({ character, documents }: ReturnType<typeof fighterChoosingAFeat>) {
  const readers = createSnapshotReaders(scopeObjects(documents))
  const ruleContext = await prepareCharacterRuleContext(character, system, undefined, readers)
  return prepareCharacterBuilderFromContext({
    character,
    current: null,
    mode: 'create',
    context: await assembleCharacterBuilderContext(character, ruleContext, {
      scope: 'resolution',
      readers
    })
  })
}

/** A level 1 Fighter whose class offers one of the feats, with the given Strength score. */
function fighterChoosingAFeat(strength: '15' | '8') {
  const fixture = readyFighterFixture()
  const [baseClass] = fixture.documents.CLASS
  const featChoice = {
    id: testUuid(0xfe10),
    label: 'Feat Training',
    description: 'Choose a feat.',
    availableAtLevel: 1,
    order: 0,
    grants: {
      feats: [
        {
          id: testUuid(0xfe11),
          grantKind: 'FEAT_GRANT' as const,
          selectionKind: 'CHOSEN' as const,
          scalingKind: 'NONE' as const,
          count: 1,
          selectionDuplicatePolicy: 'UNIQUE' as const,
          authoringModeKind: 'SELECTED' as const,
          featIds: feats.map(({ id }) => id),
          order: 0
        }
      ]
    }
  }
  return {
    character: withStrength(fixture.character, strength),
    documents: {
      ...fixture.documents,
      CLASS: [{ ...baseClass, features: [featChoice] }],
      FEAT: feats
    }
  }
}

function withStrength(character: CharacterAuthored, strength: '15' | '8'): CharacterAuthored {
  return {
    ...character,
    intent: {
      ...character.intent,
      abilities: {
        method: 'STANDARD_ARRAY',
        assignments: [
          { ability: 'STRENGTH', option: strength },
          { ability: 'DEXTERITY', option: '14' },
          { ability: 'CONSTITUTION', option: '13' },
          { ability: 'INTELLIGENCE', option: '12' },
          { ability: 'WISDOM', option: '10' },
          { ability: 'CHARISMA', option: strength === '15' ? '8' : '15' }
        ]
      }
    }
  }
}

async function choose(fixture: ReturnType<typeof fighterChoosingAFeat>, featId: string) {
  const { resolution } = await prepare(fixture)
  const [choice] = resolution.chosenGrantChoices
  if (!choice) throw new Error('Expected the feat choice.')
  return {
    ...fixture.character,
    intent: {
      ...fixture.character.intent,
      chosenGrantSelections: [
        {
          id: crypto.randomUUID(),
          grantId: choice.grantId,
          source: choice.source,
          timing: choice.timing,
          targetIds: [featId]
        }
      ]
    }
  }
}

const offered = async (fixture: ReturnType<typeof fighterChoosingAFeat>) => {
  const { resolution } = await prepare(fixture)
  return Object.fromEntries(
    resolution.chosenGrantChoices[0]!.options.map((option) => [
      option.label,
      option.disabledReason ?? 'allowed'
    ])
  )
}

describe('feat prerequisites in the Builder', () => {
  it('states the prerequisite of every SRD feat as the book does', () => {
    expect(
      Object.fromEntries(
        srdFeats.map((feat) => [feat.label, describePrerequisiteGroups(feat.prerequisites)])
      )
    ).toEqual({ Grappler: ['Strength 13 or higher'] })
  })

  it('keeps every feat listed and disables the ones the Character does not meet', async () => {
    const skill = srdSystemRecord.skills[0]!.label
    expect(await offered(fighterChoosingAFeat('15'))).toEqual({
      Grappler: 'allowed',
      'Skilled Hand': `Requires proficiency in ${skill}`,
      'War Caster': 'Requires spellcasting',
      'Open Feat': 'allowed'
    })
    expect((await offered(fighterChoosingAFeat('8'))).Grappler).toBe(
      'Requires Strength 13 or higher'
    )
  })

  it('accepts a feat whose prerequisite is met', async () => {
    const fixture = fighterChoosingAFeat('15')
    const character = await choose(fixture, grappler.id)
    const prepared = await prepare({ ...fixture, character })
    expect(prepared.resolution.readiness.ready).toBe(true)
    expect(prepared.character.intent.chosenGrantSelections?.[0]?.targetIds).toEqual([grappler.id])
  })

  it.each([
    ['was never met', grappler.id, '8'],
    ['is a proficiency the Character lacks', skilled.id, '15'],
    ['is spellcasting the Character lacks', caster.id, '15']
  ] as const)('drops a pick whose prerequisite %s', async (_name, featId, strength) => {
    const fixture = fighterChoosingAFeat(strength)
    const character = await choose(fixture, featId)
    const prepared = await prepare({ ...fixture, character })
    expect(prepared.character.intent.chosenGrantSelections).toBeUndefined()
    expect(prepared.resolution.readiness.ready).toBe(false)
  })

  it('drops a taken feat once the Character loses its prerequisite', async () => {
    const fixture = fighterChoosingAFeat('15')
    const taken = await choose(fixture, grappler.id)
    const prepared = await prepare({ ...fixture, character: withStrength(taken, '8') })
    expect(prepared.character.intent.chosenGrantSelections).toBeUndefined()
  })
})
