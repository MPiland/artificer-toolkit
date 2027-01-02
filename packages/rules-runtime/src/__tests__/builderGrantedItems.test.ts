import type { CharacterAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { acolyte } from '@artificer-toolkit/source-data/srd/backgrounds/acolyte.js'
import { srdClasses } from '@artificer-toolkit/source-data/srd/classes/index.js'
import { srdRaces } from '@artificer-toolkit/source-data/srd/races/index.js'
import { describe, expect, it } from 'vitest'

import { resolveSnapshotCharacterBuilderPayload } from '../character/snapshotBuilderEvaluation.js'
import { createSnapshotReaders } from '../character/snapshotReaders.js'
import { readyFighterFixture, scopeObjects, system } from '../testing/characterContextFixtures.js'
import { srdBuilderPayload, srdCharacter, withSrdChoicesAnswered } from '../testing/srdBuilder.js'

/** BUILDER-8.1: everything a Character has, each with every source that gives it. */

type Payload = Awaited<ReturnType<typeof srdBuilderPayload>>

const classNamed = (label: string) => {
  const record = srdClasses.find((entry) => entry.label === label)
  if (!record) throw new Error(`Expected the SRD ${label}.`)
  return record.id
}
const raceNamed = (label: string) => {
  const record = srdRaces.find((entry) => entry.label === label)
  if (!record) throw new Error(`Expected the SRD ${label}.`)
  return 'parentRaceId' in record
    ? { raceId: record.parentRaceId, subraceId: record.id }
    : { raceId: record.id }
}

const itemsOf = ({ view }: Payload, groupId: string) =>
  view.review.granted
    .filter((group) => group.id === groupId)
    .flatMap((group) => group.sections)
    .flatMap((section) => section.items)

/** Where the Character gets each of these, as the player reads it. */
const sourcesIn = (payload: Payload, groupId: string, labels: readonly string[]) =>
  Object.fromEntries(
    labels.map((label) => {
      const rows = itemsOf(payload, groupId).filter((item) => item.label === label)
      // Two rows for one thing would hide that it has two sources.
      expect(rows.length, label).toBeLessThanOrEqual(1)
      return [label, rows[0]?.sources.map((source) => source.label)]
    })
  )

describe('what a Character has and where it comes from', () => {
  it('names the race, class, background, feature and pick that give each proficiency', async () => {
    const answered = await withSrdChoicesAnswered(
      srdCharacter({
        race: raceNamed('High Elf'),
        background: { backgroundId: acolyte.id },
        classes: [
          { classId: classNamed('Rogue'), classLevel: 1 },
          { classId: classNamed('Bard'), classLevel: 1 }
        ]
      })
    )
    const payload = await srdBuilderPayload(answered)
    const expertise = payload.view.classes.selectedClasses[0]!.grantChoices.find(
      (choice) => choice.proficiencyLevel === 'DOUBLE'
    )!
    const doubled = expertise.options.find(
      (option) => option.id === expertise.selectedTargetIds[0]
    )!.label

    expect(
      sourcesIn(payload, 'PROFICIENCIES', [
        'Light armor',
        'Longsword',
        'Perception',
        'Religion',
        'Dexterity',
        'Charisma',
        doubled
      ])
    ).toEqual({
      'Light armor': ['Rogue 1', 'Bard 1'],
      Longsword: ['Rogue 1', 'Elf Weapon Training, High Elf'],
      Perception: ['Keen Senses, Elf'],
      Religion: ['Acolyte'],
      Dexterity: ['Rogue 1'],
      // The Bard's saving throws belong to a first class only.
      Charisma: undefined,
      [doubled]: ['Rogue 1', 'Expertise, Rogue 1']
    })
  }, 30_000)

  it('gives one row to a feature two classes share, with the level each gives it at', async () => {
    const payload = await srdBuilderPayload(
      srdCharacter({
        race: raceNamed('High Elf'),
        classes: [
          { classId: classNamed('Fighter'), classLevel: 5 },
          { classId: classNamed('Ranger'), classLevel: 6 },
          { classId: classNamed('Bard'), classLevel: 1 }
        ]
      })
    )

    expect(
      sourcesIn(payload, 'FEATURES', ['Extra Attack', 'Fighting Style', 'Spellcasting', 'Trance'])
    ).toEqual({
      'Extra Attack': ['Fighter 5', 'Ranger 5'],
      'Fighting Style': ['Fighter 1', 'Ranger 2'],
      Spellcasting: ['Ranger 2', 'Bard 1'],
      Trance: ['Elf']
    })
  }, 30_000)

  it('names the list, feature, subclass and option that give each spell', async () => {
    const answered = await withSrdChoicesAnswered(
      srdCharacter({
        race: raceNamed('Tiefling'),
        classes: [
          {
            classId: classNamed('Cleric'),
            classLevel: 3,
            subclassId: classNamed('Life Domain')
          },
          { classId: classNamed('Warlock'), classLevel: 2 }
        ]
      })
    )
    const payload = await srdBuilderPayload(answered)
    const warlock = payload.view.classes.selectedClasses[1]!
    const [known] = warlock.spellChoices[0]!.selectedSpellIds
    const knownLabel = warlock.spellChoices[0]!.spellOptions.find(({ id }) => id === known)!.label

    expect(
      sourcesIn(payload, 'SPELLS', ['Thaumaturgy', 'Bless', 'Spiritual Weapon', knownLabel])
    ).toEqual({
      Thaumaturgy: expect.arrayContaining(['Infernal Legacy, Tiefling']),
      Bless: ['Domain Spells, Life Domain 1'],
      'Spiritual Weapon': ['Domain Spells, Life Domain 1'],
      [knownLabel]: expect.arrayContaining(['Warlock 2'])
    })
    // Granted only at Cleric 5.
    expect(itemsOf(payload, 'SPELLS').map((item) => item.label)).not.toContain('Revivify')
  }, 30_000)

  it('lists the spells of the specialization the Character chose and of no other', async () => {
    const circle = classNamed('Circle of the Land')
    const druid = (specializationId: string) =>
      srdCharacter({
        classes: [
          { classId: classNamed('Druid'), classLevel: 3, subclassId: circle, specializationId }
        ]
      })
    const subclass = srdClasses.find(({ id }) => id === circle)!
    const specializations = 'specializations' in subclass ? (subclass.specializations ?? []) : []
    const spellsIn = async (label: string) =>
      itemsOf(
        await srdBuilderPayload(druid(specializations.find((entry) => entry.label === label)!.id)),
        'SPELLS'
      ).map((item) => item.label)

    expect(await spellsIn('Arctic')).toEqual(['Hold Person', 'Spike Growth'])
    expect(await spellsIn('Desert')).toEqual(['Blur', 'Silence'])
  }, 30_000)

  it('opens the control of a pick, and the place that shows a fixed grant', async () => {
    const payload = await srdBuilderPayload(
      await withSrdChoicesAnswered(
        srdCharacter({
          race: raceNamed('High Elf'),
          background: { backgroundId: acolyte.id },
          classes: [{ classId: classNamed('Rogue'), classLevel: 1 }]
        })
      )
    )
    const { view } = payload
    const sourceOf = (groupId: string, label: string, source: string) =>
      itemsOf(payload, groupId)
        .find((item) => item.label === label)!
        .sources.find((entry) => entry.label === source)
    const [rogue] = view.classes.selectedClasses
    const skills = rogue!.grantChoices.find((choice) => choice.displayCategory === 'SKILLS')!
    const picked = skills.options.find((option) => option.id === skills.selectedTargetIds[0])!

    expect(sourceOf('PROFICIENCIES', picked.label, 'Rogue 1')).toMatchObject({
      id: skills.id,
      sectionId: 'CLASSES'
    })
    expect(sourceOf('PROFICIENCIES', 'Light armor', 'Rogue 1')).toMatchObject({
      id: rogue!.proficiencyGroups.find((group) => group.category === 'ARMOR')!.id,
      sectionId: 'CLASSES'
    })
    expect(sourceOf('PROFICIENCIES', 'Religion', 'Acolyte')).toMatchObject({
      id: view.background.proficiencyGroups.find((group) => group.category === 'SKILLS')!.id,
      sectionId: 'BACKGROUND'
    })
    // A feature's own row and what the feature gives open the same card.
    expect(sourceOf('PROFICIENCIES', 'Perception', 'Keen Senses, Elf')).toMatchObject({
      id: sourceOf('FEATURES', 'Keen Senses', 'Elf')!.id,
      sectionId: 'RACE'
    })
  }, 30_000)

  it('sends a feat and what it gives to the feature that gives the feat', async () => {
    const payload = await featPayload()
    const from = { label: 'Special Training, Acolyte', sectionId: 'BACKGROUND' }
    const [feat] = itemsOf(payload, 'FEATURES').filter((item) => item.label === 'Night Scholar')
    const [given] = itemsOf(payload, 'PROFICIENCIES').filter((item) => item.label === 'Arcana')

    expect(feat!.sources).toEqual([{ ...from, id: expect.any(String) }])
    expect(given!.sources).toEqual([
      { label: 'Night Scholar', sectionId: 'BACKGROUND', id: feat!.sources[0]!.id }
    ])
  })
})

/** A Fighter whose Background has one feature that gives a feat with a skill. */
async function featPayload(): Promise<Payload> {
  const { character, documents } = readyFighterFixture()
  const id = (suffix: number) => `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`
  const arcana = system.skills.find((skill) => skill.label === 'Arcana')!
  const fixed = { selectionKind: 'GRANTED', scalingKind: 'NONE', authoringModeKind: 'SELECTED' }
  const feat = {
    id: id(1),
    label: 'Night Scholar',
    description: 'You read late.',
    userId: id(9),
    systemId: system.id,
    grants: {
      proficiencies: [
        {
          ...fixed,
          id: id(2),
          grantKind: 'PROFICIENCY_GRANT',
          proficiencyKind: 'SKILL',
          level: 'FULL',
          skillIds: [arcana.id],
          order: 0
        }
      ]
    }
  }
  const [background] = documents.BACKGROUND
  return resolveSnapshotCharacterBuilderPayload(
    {
      character: character as CharacterAuthored,
      previousCharacter: null,
      mode: 'create',
      system,
      publicId: 'granted-items',
      baseActiveUpdatedAt: null,
      contentMaturity: null
    },
    createSnapshotReaders(
      scopeObjects({
        ...documents,
        FEAT: [feat],
        BACKGROUND: [
          {
            ...background,
            features: [
              {
                id: id(3),
                label: 'Special Training',
                description: 'You gain a feat.',
                availableAtLevel: 1,
                order: 0,
                grants: {
                  feats: [
                    { ...fixed, id: id(4), grantKind: 'FEAT_GRANT', featIds: [feat.id], order: 0 }
                  ]
                }
              }
            ]
          }
        ]
      })
    )
  )
}
