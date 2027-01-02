import type {
  FeatGrantAuthored,
  ModifierGrantAuthored,
  ProficiencyGrantAuthored
} from '@artificer-toolkit/shared/authored'
import type {
  CharacterAuthored,
  CharacterProvenance,
  FeatAuthored
} from '@artificer-toolkit/shared/subjects/authored'
import { fireBolt } from '@artificer-toolkit/source-data/srd/spells/fire-bolt.js'
import {
  SRD_LANGUAGES,
  SRD_SKILLS,
  SRD_SYSTEM_ID
} from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import { reconcileCharacterAuthoredSourceLoss } from '../character/characterSourceLoss.js'
import { getCharacterAuthoredChoiceKinds } from '../character/characterSourceReferences.js'
import {
  previewSnapshotCharacterBuilder,
  resolveSnapshotCharacterBuilderPayload
} from '../character/snapshotBuilderEvaluation.js'
import { createSnapshotReaders } from '../character/snapshotReaders.js'
import {
  prepareFixtureContext,
  prepareFixtureSheet,
  readyFighterFixture,
  scopeObjects,
  system
} from '../testing/characterContextFixtures.js'
import { testUuid } from '../testing/dnd5eSrdEncounter.js'
import { sampleFacet } from '../testing/facetConditionSamples.js'

/**
 * BUILDER-9.T2: a feat a Character is granted, picked or automatic, applies to the Character. The
 * Builder prepares the Character as the browser does, and the Sheet is the real projection.
 */

type Skill = (typeof SRD_SKILLS)[number]

function skillOf(code: string): Skill {
  const skill = SRD_SKILLS.find((entry) => entry.code === code)
  if (!skill) throw new Error(`Expected the ${code} skill.`)
  return skill
}
const arcana = skillOf('ARCANA')
const stealth = skillOf('STEALTH')
const survival = skillOf('SURVIVAL')

const skillGrant = (id: number, skill: Skill): ProficiencyGrantAuthored => ({
  id: testUuid(id),
  grantKind: 'PROFICIENCY_GRANT',
  proficiencyKind: 'SKILL',
  scalingKind: 'NONE',
  selectionKind: 'GRANTED',
  level: 'FULL',
  authoringModeKind: 'SELECTED',
  skillIds: [skill.id],
  order: 0
})

const skillChoice = (id: number): ProficiencyGrantAuthored => ({
  id: testUuid(id),
  grantKind: 'PROFICIENCY_GRANT',
  proficiencyKind: 'SKILL',
  scalingKind: 'NONE',
  selectionKind: 'CHOSEN',
  level: 'FULL',
  count: 1,
  selectionDuplicatePolicy: 'UNIQUE',
  authoringModeKind: 'ALL',
  order: 0
})

const strengthGrant = (id: number): ModifierGrantAuthored => ({
  id: testUuid(id),
  grantKind: 'MODIFIER_GRANT',
  valueDomainCode: 'ABILITY_SCORE',
  domain: { ability: 'STRENGTH' },
  modifierKind: 'BONUS',
  scope: 'GLOBAL',
  selectionKind: 'GRANTED',
  payload: { valueKind: 'FIXED', amount: 2 },
  order: 0
})

const fixedFeats = (id: number, ...feats: { id: string }[]): FeatGrantAuthored => ({
  id: testUuid(id),
  grantKind: 'FEAT_GRANT',
  selectionKind: 'GRANTED',
  scalingKind: 'NONE',
  authoringModeKind: 'SELECTED',
  featIds: feats.map((feat) => feat.id),
  order: 0
})

/** The player picks one feat of any kind. */
const featChoice = (id: number): FeatGrantAuthored => ({
  id: testUuid(id),
  grantKind: 'FEAT_GRANT',
  selectionKind: 'CHOSEN',
  scalingKind: 'NONE',
  count: 1,
  selectionDuplicatePolicy: 'UNIQUE',
  authoringModeKind: 'ALL',
  order: 0
})

const feat = (id: number, label: string, fields: Partial<FeatAuthored> = {}): FeatAuthored => ({
  id: testUuid(id),
  label,
  description: 'Homebrew feat.',
  userId: testUuid(0xf9ff),
  systemId: SRD_SYSTEM_ID,
  ...fields
})

const FIRST_CHOICE = 0xf900
const SECOND_CHOICE = 0xf901
const NESTED_CHOICE = 0xf902

/** Arcana from the feat itself and Stealth from its feature. */
const scholar = feat(0xf910, 'Night Scholar', {
  grants: { proficiencies: [skillGrant(0xf911, arcana)] },
  features: [
    {
      id: testUuid(0xf912),
      label: 'Soft Steps',
      description: 'You move quietly.',
      order: 0,
      grants: { proficiencies: [skillGrant(0xf913, stealth)] }
    }
  ]
})
const ranger = feat(0xf920, 'Far Walker', {
  grants: { proficiencies: [skillGrant(0xf921, survival)] }
})

type Documents = Parameters<typeof prepareFixtureSheet>[0]['documents']
type Fixture = { character: CharacterAuthored; documents: Documents }

/** A level 1 Fighter whose Background has one feature with these feat grants. */
function fighterWith(feats: readonly FeatAuthored[], grants: readonly FeatGrantAuthored[]) {
  const fixture = readyFighterFixture()
  const [background] = fixture.documents.BACKGROUND
  return {
    character: fixture.character,
    documents: {
      ...fixture.documents,
      FEAT: feats,
      BACKGROUND: [
        {
          ...background,
          features: [
            {
              id: testUuid(0xf9a0),
              label: 'Special Training',
              description: 'You gain a feat.',
              availableAtLevel: 1,
              order: 0,
              grants: { feats: grants }
            }
          ]
        }
      ]
    }
  } satisfies Fixture
}

const evaluation = (character: CharacterAuthored, current: CharacterAuthored | null) => ({
  character,
  previousCharacter: current,
  mode: current ? ('edit' as const) : ('create' as const),
  system,
  publicId: 'granted-feats',
  baseActiveUpdatedAt: null,
  contentMaturity: null
})

/** The Character finalization saves, as the browser previews it and commit repeats it. */
async function build({ character, documents }: Fixture, current: CharacterAuthored | null = null) {
  const readers = createSnapshotReaders(scopeObjects(documents))
  const preview = await previewSnapshotCharacterBuilder(evaluation(character, current), readers)
  return {
    ready: preview.resolution.readiness.ready,
    character: preview.character as CharacterAuthored
  }
}

/** What the Builder shows while the player edits. */
const view = ({ character, documents }: Fixture) =>
  resolveSnapshotCharacterBuilderPayload(
    evaluation(character, null),
    createSnapshotReaders(scopeObjects(documents))
  )

function pick(
  character: CharacterAuthored,
  ...picks: {
    grant: number
    targetIds: string[]
    source?: CharacterAuthored['intent']['featureAcquisitions'][number]['source']
  }[]
): CharacterAuthored {
  return {
    ...character,
    intent: {
      ...character.intent,
      chosenGrantSelections: picks.map(({ grant, targetIds, source }) => ({
        id: `pick-${grant}`,
        grantId: testUuid(grant),
        source: source ?? {
          kind: 'BACKGROUND',
          backgroundId: character.intent.background.backgroundId
        },
        timing: { kind: 'IMMEDIATE' },
        targetIds
      }))
    }
  }
}

/** The feats the Character holds, one entry for each root acquisition. */
const heldFeats = (character: CharacterAuthored) =>
  character.intent.featureAcquisitions.flatMap(({ featureId, source }) =>
    source.kind === 'FEAT' && source.featId === featureId ? [featureId] : []
  )

/** The skills the Sheet shows the Character proficient in. */
async function sheetSkills({ character, documents }: Fixture) {
  const { sheet } = await prepareFixtureSheet({ character, documents })
  return sheet.overview.skills
    .filter((skill) => skill.proficiency === 'FULL')
    .map((skill) => skill.label)
    .sort()
}

function withStrength14(character: CharacterAuthored): CharacterAuthored {
  return {
    ...character,
    intent: {
      ...character.intent,
      abilities: {
        method: 'STANDARD_ARRAY',
        assignments: [
          { ability: 'STRENGTH', option: '14' },
          { ability: 'DEXTERITY', option: '15' },
          { ability: 'CONSTITUTION', option: '13' },
          { ability: 'INTELLIGENCE', option: '12' },
          { ability: 'WISDOM', option: '10' },
          { ability: 'CHARISMA', option: '8' }
        ]
      }
    }
  }
}

describe('a granted feat applies to the Character', () => {
  it('shows a picked feat and its features on the Sheet', async () => {
    const fixture = fighterWith([scholar], [featChoice(FIRST_CHOICE)])
    const built = await build({
      ...fixture,
      character: pick(fixture.character, { grant: FIRST_CHOICE, targetIds: [scholar.id] })
    })
    expect(built.ready).toBe(true)
    expect(await sheetSkills({ ...fixture, character: built.character })).toEqual([
      arcana.label,
      stealth.label
    ])
  })

  it('shows an automatic feat on the Sheet', async () => {
    const fixture = fighterWith([scholar], [fixedFeats(FIRST_CHOICE, scholar)])
    const built = await build(fixture)
    expect(built.ready).toBe(true)
    expect(await sheetSkills({ ...fixture, character: built.character })).toEqual([
      arcana.label,
      stealth.label
    ])
  })

  it('applies an automatic feat only from the level that grants it', async () => {
    const atLevel = (level: number): FeatGrantAuthored => ({
      id: testUuid(FIRST_CHOICE),
      grantKind: 'FEAT_GRANT',
      selectionKind: 'GRANTED',
      scalingKind: 'PER_LEVEL',
      progression: {
        scalingSource: 'CHARACTER_LEVEL',
        levels: [
          {
            id: testUuid(0xf914),
            level,
            authoringModeKind: 'SELECTED',
            featIds: [scholar.id],
            order: 0
          }
        ]
      },
      order: 0
    })
    expect(heldFeats((await build(fighterWith([scholar], [atLevel(1)]))).character)).toEqual([
      scholar.id
    ])
    expect(heldFeats((await build(fighterWith([scholar], [atLevel(2)]))).character)).toEqual([])
  })

  it('shows feats nested in another feat, automatic and picked', async () => {
    const mentor = feat(0xf930, 'Mentor', {
      grants: { feats: [fixedFeats(0xf931, scholar), featChoice(NESTED_CHOICE)] }
    })
    const fixture = fighterWith([mentor, scholar, ranger], [featChoice(FIRST_CHOICE)])
    const built = await build({
      ...fixture,
      character: pick(
        fixture.character,
        { grant: FIRST_CHOICE, targetIds: [mentor.id] },
        {
          grant: NESTED_CHOICE,
          targetIds: [ranger.id],
          source: { kind: 'FEAT', featId: mentor.id }
        }
      )
    })
    expect(built.ready).toBe(true)
    expect(await sheetSkills({ ...fixture, character: built.character })).toEqual([
      arcana.label,
      stealth.label,
      survival.label
    ])
  })

  it('reads the Spells an automatic feat grants', async () => {
    const spark = feat(0xf940, 'Spark', {
      grants: {
        spells: [
          {
            id: testUuid(0xf941),
            grantKind: 'SPELL_GRANT',
            selectionKind: 'GRANTED',
            scalingKind: 'NONE',
            authoringModeKind: 'SELECTED',
            spellIds: [fireBolt.id],
            order: 0
          }
        ]
      }
    })
    const fixture = fighterWith([spark], [fixedFeats(FIRST_CHOICE, spark)])
    const documents = { ...fixture.documents, SPELL: [fireBolt] }
    const { character } = await build({ ...fixture, documents })
    const { ruleEvaluation } = await prepareFixtureSheet({ character, documents })
    expect(JSON.stringify(ruleEvaluation.facts.spellAccessCandidates)).toContain(fireBolt.id)
  })
})

describe('the feats a Character holds follow what grants them', () => {
  it('keeps the same acquisitions when the Character is prepared again', async () => {
    const fixture = fighterWith([scholar], [featChoice(FIRST_CHOICE)])
    const first = await build({
      ...fixture,
      character: pick(fixture.character, { grant: FIRST_CHOICE, targetIds: [scholar.id] })
    })
    const again = await build({ ...fixture, character: first.character }, first.character)
    expect(heldFeats(first.character)).toEqual([scholar.id])
    expect(again.character.intent.featureAcquisitions).toEqual(
      first.character.intent.featureAcquisitions
    )
  })

  it('replaces a feat with the one picked instead', async () => {
    const fixture = fighterWith([scholar, ranger], [featChoice(FIRST_CHOICE)])
    const taken = await build({
      ...fixture,
      character: pick(fixture.character, { grant: FIRST_CHOICE, targetIds: [scholar.id] })
    })
    const swapped = await build(
      {
        ...fixture,
        character: pick(taken.character, { grant: FIRST_CHOICE, targetIds: [ranger.id] })
      },
      taken.character
    )
    expect(heldFeats(swapped.character)).toEqual([ranger.id])
    expect(await sheetSkills({ ...fixture, character: swapped.character })).toEqual([
      survival.label
    ])
  })

  it('removes an automatic feat with the feature that granted it', async () => {
    const fixture = fighterWith([scholar], [fixedFeats(FIRST_CHOICE, scholar)])
    const { character } = await build(fixture)
    const without = await build(
      {
        character,
        documents: {
          ...fixture.documents,
          BACKGROUND: fixture.documents.BACKGROUND.map((row) => ({ ...row, features: [] }))
        }
      },
      character
    )
    expect(heldFeats(character)).toEqual([scholar.id])
    expect(without.character.intent.featureAcquisitions).toEqual([])
  })

  it('holds a feat granted twice once', async () => {
    const fixture = fighterWith(
      [scholar],
      [fixedFeats(FIRST_CHOICE, scholar), featChoice(SECOND_CHOICE)]
    )
    const built = await build({
      ...fixture,
      character: pick(fixture.character, { grant: SECOND_CHOICE, targetIds: [scholar.id] })
    })
    expect(built.ready).toBe(true)
    expect(heldFeats(built.character)).toEqual([scholar.id])
  })

  it('settles feats that grant each other, and lets go of both', async () => {
    const tailId = testUuid(0xf952)
    const head = feat(0xf950, 'Head', { grants: { feats: [fixedFeats(0xf951, { id: tailId })] } })
    const tail = feat(0xf952, 'Tail', { grants: { feats: [fixedFeats(0xf953, head)] } })
    const fixture = fighterWith([head, tail, ranger], [featChoice(FIRST_CHOICE)])
    const taken = await build({
      ...fixture,
      character: pick(fixture.character, { grant: FIRST_CHOICE, targetIds: [head.id] })
    })
    expect(heldFeats(taken.character)).toEqual([head.id, tail.id])
    const dropped = await build(
      {
        ...fixture,
        character: pick(taken.character, { grant: FIRST_CHOICE, targetIds: [ranger.id] })
      },
      taken.character
    )
    expect(heldFeats(dropped.character)).toEqual([ranger.id])
  })

  it('removes a lost feat and the feats only it granted', async () => {
    const mentor = feat(0xf930, 'Mentor', { grants: { feats: [fixedFeats(0xf931, scholar)] } })
    const fixture = fighterWith([mentor, scholar], [featChoice(FIRST_CHOICE)])
    const { character } = await build({
      ...fixture,
      character: pick(fixture.character, { grant: FIRST_CHOICE, targetIds: [mentor.id] })
    })
    expect(heldFeats(character)).toEqual([mentor.id, scholar.id])
    const lost = reconcileCharacterAuthoredSourceLoss(
      character,
      { subjectKind: 'FEAT', subjectId: mentor.id },
      getCharacterAuthoredChoiceKinds(
        character,
        await prepareFixtureContext(character, fixture.documents)
      )
    )
    const repaired = await build(
      { character: lost, documents: { ...fixture.documents, FEAT: [scholar] } },
      lost
    )
    expect(repaired.ready).toBe(false)
    expect(repaired.character.intent.featureAcquisitions).toEqual([])
  })
})

describe('feat prerequisites and the feats already held', () => {
  // Needs Strength 15, and adds 2 Strength.
  const mighty = feat(0xf960, 'Mighty', {
    prerequisites: sampleFacet('CHARACTER', 'ABILITY_SCORE') as FeatAuthored['prerequisites'],
    grants: { modifiers: [strengthGrant(0xf961)] }
  })
  const training = feat(0xf962, 'Weight Training', {
    grants: { modifiers: [strengthGrant(0xf963)] }
  })

  it('never lets a feat meet its own prerequisite', async () => {
    const fixture = fighterWith([mighty], [featChoice(FIRST_CHOICE)])
    const character = pick(withStrength14(fixture.character), {
      grant: FIRST_CHOICE,
      targetIds: [mighty.id]
    })
    const shown = await view({ ...fixture, character })
    expect(shown.resolution.validations.map(({ code }) => code)).toContain(
      'FEAT_PREREQUISITE_UNMET'
    )
    const built = await build({ ...fixture, character })
    expect(built.ready).toBe(false)
    expect(built.character.intent.chosenGrantSelections).toBeUndefined()
    expect(built.character.intent.featureAcquisitions).toEqual([])
  })

  it('lets one feat meet the prerequisite of another', async () => {
    const fixture = fighterWith(
      [mighty, training],
      [featChoice(FIRST_CHOICE), featChoice(SECOND_CHOICE)]
    )
    const built = await build({
      ...fixture,
      character: pick(
        withStrength14(fixture.character),
        { grant: FIRST_CHOICE, targetIds: [mighty.id] },
        { grant: SECOND_CHOICE, targetIds: [training.id] }
      )
    })
    expect(built.ready).toBe(true)
    expect(heldFeats(built.character).sort()).toEqual([mighty.id, training.id].sort())
  })
})

describe("a picked feat's own choices in the Builder view", () => {
  const LANGUAGE_CHOICE = 0xf971
  const SPECIALTY_ID = testUuid(0xf972)
  const OPTION_ID = testUuid(0xf973)
  const ASKING_OPTION_ID = testUuid(0xf975)
  const OPTION_CHOICE = 0xf976
  const linguist = feat(0xf970, 'Linguist', {
    grants: {
      proficiencies: [
        {
          id: testUuid(LANGUAGE_CHOICE),
          grantKind: 'PROFICIENCY_GRANT',
          proficiencyKind: 'LANGUAGE',
          scalingKind: 'NONE',
          selectionKind: 'CHOSEN',
          level: 'FULL',
          count: 1,
          selectionDuplicatePolicy: 'UNIQUE',
          authoringModeKind: 'ALL',
          order: 0
        }
      ]
    },
    features: [
      {
        id: SPECIALTY_ID,
        label: 'Specialty',
        description: 'Pick one.',
        order: 0,
        optionChoices: [{ level: 1, count: 1 }],
        options: [
          {
            id: OPTION_ID,
            label: 'Scribe',
            description: 'You know Arcana.',
            order: 0,
            grants: { proficiencies: [skillGrant(0xf974, arcana)] }
          },
          {
            id: ASKING_OPTION_ID,
            label: 'Guide',
            description: 'You learn a skill of your choice.',
            order: 1,
            grants: { proficiencies: [skillChoice(OPTION_CHOICE)] }
          }
        ]
      }
    ]
  })
  const source = { kind: 'FEAT' as const, featId: linguist.id }

  /** The Character with the feat picked and both of its choices answered. */
  function answered(character: CharacterAuthored, pickedFeatId: string): CharacterAuthored {
    const picked = pick(
      character,
      { grant: FIRST_CHOICE, targetIds: [pickedFeatId] },
      { grant: LANGUAGE_CHOICE, targetIds: [SRD_LANGUAGES[0]!.id], source }
    )
    return {
      ...picked,
      intent: {
        ...picked.intent,
        featureAcquisitions: [
          {
            id: 'specialty',
            featureId: SPECIALTY_ID,
            source,
            timing: { kind: 'IMMEDIATE' },
            selections: [{ selectionKey: 'options', values: [{ kind: 'ID', id: OPTION_ID }] }]
          }
        ]
      }
    }
  }

  it('lists them as soon as the feat is picked', async () => {
    const fixture = fighterWith([linguist], [featChoice(FIRST_CHOICE)])
    const character = pick(fixture.character, { grant: FIRST_CHOICE, targetIds: [linguist.id] })
    const shown = await view({ ...fixture, character })
    expect(shown.character.intent.featureAcquisitions).toEqual([])
    expect(shown.view.review.ready).toBe(false)
    expect(shown.view.feats).toMatchObject([
      {
        featId: linguist.id,
        label: 'Linguist',
        description: 'Homebrew feat.',
        features: [{ label: 'Specialty' }],
        grantChoices: [{ grantId: testUuid(LANGUAGE_CHOICE), requiredCount: 1, source }],
        featureChoices: [
          {
            featureId: SPECIALTY_ID,
            requiredCount: 1,
            source,
            options: [{ id: OPTION_ID }, { id: ASKING_OPTION_ID }]
          }
        ]
      }
    ])
  })

  /** What Review lists, and the id of every control the Builder shows. */
  async function missing(fixture: Fixture) {
    const { view: shown } = await view(fixture)
    const controls = [shown.race, shown.background, ...shown.feats].flatMap((holder) => [
      ...holder.grantChoices.map(({ id }) => id),
      ...holder.featureChoices.map(({ id }) => id)
    ])
    return shown.review.items.map(({ sectionId, choice, message }) => ({
      place: `${sectionId}: ${choice?.title}`,
      message,
      hasControl: controls.filter((id) => id === choice?.id).length === 1
    }))
  }

  const specialty = (source: CharacterProvenance, optionId: string) => ({
    id: 'specialty',
    featureId: SPECIALTY_ID,
    source,
    timing: { kind: 'IMMEDIATE' as const },
    selections: [{ selectionKey: 'options', values: [{ kind: 'ID' as const, id: optionId }] }]
  })

  it('names every missing choice by what asks for it, in the step that gives the feat', async () => {
    const fixture = fighterWith([linguist], [featChoice(FIRST_CHOICE)])
    const background = fixture.documents.BACKGROUND[0]!.label
    expect(await missing(fixture)).toEqual([
      {
        place: `BACKGROUND: Special Training, ${background}`,
        message: 'Choose 1.',
        hasControl: true
      }
    ])

    const picked = pick(fixture.character, { grant: FIRST_CHOICE, targetIds: [linguist.id] })
    expect(await missing({ ...fixture, character: picked })).toEqual([
      { place: 'BACKGROUND: Languages, Linguist', message: 'Choose 1.', hasControl: true },
      { place: 'BACKGROUND: Specialty, Linguist', message: 'Choose 1.', hasControl: true }
    ])

    const answeredOption: CharacterAuthored = {
      ...picked,
      intent: { ...picked.intent, featureAcquisitions: [specialty(source, ASKING_OPTION_ID)] }
    }
    expect(await missing({ ...fixture, character: answeredOption })).toEqual([
      { place: 'BACKGROUND: Specialty: Guide, Linguist', message: 'Choose 1.', hasControl: true },
      { place: 'BACKGROUND: Languages, Linguist', message: 'Choose 1.', hasControl: true }
    ])
  })

  it("shows what a chosen option of the Background's own feature asks for", async () => {
    const fixture = fighterWith([], [])
    const [background] = fixture.documents.BACKGROUND
    const documents = {
      ...fixture.documents,
      BACKGROUND: [{ ...background!, features: linguist.features }]
    }
    const character: CharacterAuthored = {
      ...fixture.character,
      intent: {
        ...fixture.character.intent,
        featureAcquisitions: [
          specialty({ kind: 'BACKGROUND', backgroundId: background!.id }, ASKING_OPTION_ID)
        ]
      }
    }
    expect(await missing({ character, documents })).toEqual([
      {
        place: `BACKGROUND: Specialty: Guide, ${background!.label}`,
        message: 'Choose 1.',
        hasControl: true
      }
    ])
  })

  it('places a feat once, by what gives it first, and a nested feat in the same step', async () => {
    const mentor = feat(0xf930, 'Mentor', { grants: { feats: [fixedFeats(0xf931, linguist)] } })
    const nested = fighterWith([mentor, linguist], [featChoice(FIRST_CHOICE)])
    const character = pick(nested.character, { grant: FIRST_CHOICE, targetIds: [mentor.id] })
    expect(await missing({ ...nested, character })).toEqual([
      { place: 'BACKGROUND: Languages, Linguist', message: 'Choose 1.', hasControl: true },
      { place: 'BACKGROUND: Specialty, Linguist', message: 'Choose 1.', hasControl: true }
    ])
    const shown = await view({ ...nested, character })
    expect(shown.view.feats.map(({ featId, givenBy }) => [featId, givenBy])).toEqual([
      [linguist.id, { source: { kind: 'FEAT', featId: mentor.id } }],
      [
        mentor.id,
        {
          source: { kind: 'BACKGROUND', backgroundId: character.intent.background.backgroundId },
          featureId: testUuid(0xf9a0),
          choiceId: shown.view.background.grantChoices[0]!.id
        }
      ]
    ])

    const twice = fighterWith(
      [linguist],
      [fixedFeats(FIRST_CHOICE, linguist), featChoice(SECOND_CHOICE)]
    )
    const both = pick(twice.character, { grant: SECOND_CHOICE, targetIds: [linguist.id] })
    const shownTwice = await view({ ...twice, character: both })
    expect(shownTwice.view.feats).toHaveLength(1)
    expect(shownTwice.view.feats[0]!.givenBy.choiceId).toBeUndefined()
    expect(shownTwice.view.review.items).toHaveLength(2)
  })

  it('applies the answers to the Character', async () => {
    const fixture = fighterWith([linguist], [featChoice(FIRST_CHOICE)])
    const character = answered(fixture.character, linguist.id)
    expect((await view({ ...fixture, character })).view.review.ready).toBe(true)
    const built = await build({ ...fixture, character })
    expect(built.ready).toBe(true)
    expect(await sheetSkills({ ...fixture, character: built.character })).toEqual([arcana.label])
  })

  it('drops the answers once another feat is picked instead', async () => {
    const fixture = fighterWith([linguist, scholar], [featChoice(FIRST_CHOICE)])
    const character = answered(fixture.character, scholar.id)
    expect((await view({ ...fixture, character })).view.review.ready).toBe(true)
    const built = await build({ ...fixture, character })
    expect(built.character.intent.featureAcquisitions.map(({ featureId }) => featureId)).toEqual([
      scholar.id
    ])
    expect(built.character.intent.chosenGrantSelections).toHaveLength(1)
  })
})
