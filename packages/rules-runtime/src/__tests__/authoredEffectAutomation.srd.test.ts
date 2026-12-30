import { describe, expect, it } from 'vitest'
import type { CharacterBuildSnapshot } from '@artificer-toolkit/shared/core'
import type { ClassAuthored, RaceAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { SRD_ABILITIES } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { judgeAuthoredEffectAutomation } from '../authoredEffectAutomation.js'
import { parsePublicationDocument } from '../authoredPublicationRead.js'
import { discoverCharacterActionCapabilities } from '../characterActionCapabilityDiscovery.js'
import { CharacterRuleActionUnsupportedCompilationError } from '../characterRuleActionSystemAdapter.js'
import { compileCharacterActionEntryPoints } from '../encounterActionEntryPointCompiler.js'
import {
  compilePassiveZone,
  discoverEncounterFeatureActions
} from '../encounterFeatureActionCapabilityDiscoveryRegistry.js'
import { characterRuleActionSystemAdapterRegistry } from '../platformEncounterPolicy.js'
import { isActivatedEffect } from '../spellCastCandidates.js'
import { characterStandingEffects } from '../standingEffectPlans.js'
import {
  evaluateSrdCharacter,
  SRD,
  type SrdCharacter,
  type SrdCharacterInput
} from '../testing/dnd5eSrdCharacter.js'
import {
  SRD_SYSTEM_ID,
  SRD_VOCABULARY,
  srdCreatureActor,
  testUuid
} from '../testing/dnd5eSrdEncounter.js'
import { compiledTestSpellCast } from '../testing/plannedTimedCondition.js'
import { storedCompilationOf } from '../testing/storedCompilations.js'
import { storedEquipmentSource } from '../testing/storedEquipmentSource.js'

// The whole SRD is compiled twice here, once per side of the comparison.
const WHOLE_SRD_TIMEOUT_MS = 600_000

type SubjectKind = Parameters<typeof parsePublicationDocument>[0]
type Verdict = Pick<Parameters<typeof judgeAuthoredEffectAutomation>[0], 'creatureEquipment'>

const bindings = {
  gameSystemId: SRD_SYSTEM_ID,
  conditionDefinitionIds: SRD_VOCABULARY.document.conditionTypes.map((condition) => condition.id),
  abilityDefinitions: SRD_ABILITIES.map(({ id, code }) => ({ id, code }))
}
const equipmentById = new Map(SRD.equipment.map((item) => [item.id, item]))
const classesById = new Map<string, ClassAuthored>(SRD.classes.map((entry) => [entry.id, entry]))
const racesById = new Map<string, RaceAuthored>(SRD.races.map((race) => [race.id, race]))
// The parents a subrace or Equipment variant is resolved against, as publish resolves it.
const parents = [
  ...SRD.races.map((race) => parsePublicationDocument('RACE', race)),
  ...SRD.equipment.map((item) => parsePublicationDocument('EQUIPMENT', item))
]

/** The Effects the activation warning names for one SRD document. */
function warnedEffectIds(subjectKind: SubjectKind, document: unknown, verdict: Verdict = {}) {
  const subject = parsePublicationDocument(subjectKind, document)
  const judged = judgeAuthoredEffectAutomation({
    subject,
    vocabulary: SRD_VOCABULARY,
    compilation: storedCompilationOf(subject, parents),
    ...verdict
  })
  expect(judged.failures, `${subjectKind} judged without an unexpected failure`).toEqual([])
  return judged.unautomatedEffects.map((effect) => effect.effectId).sort()
}

/**
 * What an Encounter does with every Effect a real Character holds: the ids it reads as an action,
 * a passive zone or a standing effect, and the ones among them it cannot run.
 */
function encounterReading(character: SrdCharacter) {
  const read = new Set<string>()
  const refused = new Set<string>()
  const candidates = character.facts.actionCandidates
  for (const entry of compileCharacterActionEntryPoints({
    gameSystemId: SRD_SYSTEM_ID,
    candidates,
    descriptors: discoverCharacterActionCapabilities({
      ...bindings,
      candidates,
      entryPoints: character.entryPoints
    })
  })) {
    read.add(entry.effectId)
    // The Sheet settles a spell-slot exchange, so the Encounter leaving it manual refuses nothing.
    const sheetSettled = candidates
      .find((candidate) => candidate.actionId === entry.actionId)!
      .mechanicFacts.outcomes.some((outcome) => outcome.kind === 'SPELL_SLOT_EXCHANGE')
    if (entry.compilation.kind === 'MANUAL' && !sheetSettled) refused.add(entry.effectId)
  }
  const adapter = characterRuleActionSystemAdapterRegistry.require(SRD_SYSTEM_ID)
  for (const capability of discoverCharacterActionCapabilities({
    ...bindings,
    ...character.passiveZoneSources
  })) {
    read.add(capability.effectId)
    try {
      compilePassiveZone(adapter, capability)
    } catch (error) {
      if (!(error instanceof CharacterRuleActionUnsupportedCompilationError)) throw error
      refused.add(capability.effectId)
    }
  }
  const held = new Set(
    characterStandingEffects({ ...bindings, sources: character.standingEffectSources }).map(
      (effect) => effect.effectId
    )
  )
  for (const { effectId } of character.standingEffectSources.candidates) {
    read.add(effectId)
    if (!held.has(effectId)) refused.add(effectId)
  }
  return { read, refused }
}

/** Every Feature of a document, acquired with all of its options. */
function acquiredFeatures(
  features: readonly { id: string; options?: readonly { id: string }[] }[] | undefined,
  source: CharacterBuildSnapshot['features'][number]['source'],
  classId: string
): NonNullable<SrdCharacterInput['features']> {
  return (features ?? []).map((feature) => ({
    acquisitionId: `acquired:${feature.id}`,
    featureId: feature.id,
    source,
    timing: { kind: 'CLASS_LEVEL', classId, classLevel: 20 },
    ...(feature.options?.length
      ? {
          selections: [
            {
              selectionKey: 'options',
              values: [{ kind: 'IDS', ids: feature.options.map((option) => option.id) }]
            }
          ]
        }
      : {})
  }))
}

/** Asserts the warning names exactly the document's Effects that the Character's Encounter refuses. */
function expectAgreement(
  label: string,
  warned: readonly string[],
  ownEffectIds: ReadonlySet<string>,
  character: SrdCharacter
) {
  const { refused } = encounterReading(character)
  expect(warned, label).toEqual([...refused].filter((id) => ownEffectIds.has(id)).sort())
}

/** The ids of the Effects a document authors itself, at any depth. */
function ownEffectIds(document: unknown, ids = new Set<string>(), inEffects = false): Set<string> {
  if (Array.isArray(document)) for (const item of document) ownEffectIds(item, ids, inEffects)
  else if (typeof document === 'object' && document !== null) {
    if (inEffects && 'id' in document && typeof document.id === 'string') ids.add(document.id)
    for (const [key, value] of Object.entries(document)) ownEffectIds(value, ids, key === 'effects')
  }
  return ids
}

describe('activation warning agrees with the Encounter over the whole SRD', () => {
  it(
    'names exactly the Class and subclass Effects a level 20 Character cannot run',
    () => {
      let read = 0
      for (const document of SRD.classes) {
        const base =
          document.category === 'SUBCLASS' ? classesById.get(document.parentClassId)! : document
        const character = evaluateSrdCharacter({
          classes: [
            {
              label: base.label,
              level: 20,
              ...(document.category === 'SUBCLASS' ? { subclass: document.label } : {})
            }
          ],
          features: acquiredFeatures(
            document.features,
            document.category === 'SUBCLASS'
              ? { kind: 'SUBCLASS', subclassId: document.id, classLevel: 20 }
              : { kind: 'CLASS', classId: document.id, classLevel: 20 },
            base.id
          ),
          resourceUsage: []
        })
        read += encounterReading(character).read.size
        expectAgreement(
          document.label,
          warnedEffectIds('CLASS', document),
          ownEffectIds(document),
          character
        )
      }
      expect(read).toBeGreaterThan(0)
    },
    WHOLE_SRD_TIMEOUT_MS
  )

  it(
    'names exactly the Race and subrace Effects a Character of that Race cannot run',
    () => {
      for (const document of SRD.races) {
        const base =
          document.category === 'SUBRACE' ? racesById.get(document.parentRaceId)! : document
        const character = evaluateSrdCharacter({
          classes: [{ label: 'Fighter', level: 20 }],
          race: base.label,
          ...(document.category === 'SUBRACE' ? { subrace: document.label } : {}),
          resourceUsage: []
        })
        expectAgreement(
          document.label,
          warnedEffectIds('RACE', document),
          ownEffectIds(document),
          character
        )
      }
    },
    WHOLE_SRD_TIMEOUT_MS
  )

  it(
    'names exactly the Equipment Effects a Character holding the item cannot run',
    () => {
      let read = 0
      for (const document of SRD.equipment) {
        const character = evaluateSrdCharacter({
          classes: [{ label: 'Fighter', level: 20 }],
          items: [{ label: document.label, equipped: true, attuned: true }],
          resourceUsage: []
        })
        read += encounterReading(character).read.size
        expectAgreement(
          document.label,
          warnedEffectIds('EQUIPMENT', document),
          ownEffectIds(document),
          character
        )
      }
      expect(read).toBeGreaterThan(0)
    },
    WHOLE_SRD_TIMEOUT_MS
  )

  it(
    'names exactly the Creature actions a Run lists unavailable',
    () => {
      for (const [index, document] of SRD.creatures.entries()) {
        const unavailable = discoverEncounterFeatureActions({
          actor: srdCreatureActor({ id: testUuid(index + 1), creature: document }),
          conditionDefinitionIds: bindings.conditionDefinitionIds,
          abilityDefinitions: bindings.abilityDefinitions,
          spells: new Map()
        }).unavailable
        expect(
          warnedEffectIds('CREATURE', document, {
            creatureEquipment: new Map(
              (document.equipmentLoadout ?? []).map(({ equipmentId }) => [
                equipmentId,
                storedEquipmentSource(equipmentById.get(equipmentId), (id) => equipmentById.get(id))
              ])
            )
          }),
          document.label
        ).toEqual([...new Set(unavailable.map((action) => action.effectId))].sort())
      }
    },
    WHOLE_SRD_TIMEOUT_MS
  )

  it(
    'warns about a Spell exactly when a slot cast of it compiles to no Encounter action',
    () => {
      for (const document of SRD.spells) {
        if (!(document.effects ?? []).some(isActivatedEffect)) continue
        const cast = () =>
          compiledTestSpellCast({
            spell: document,
            cast: {
              sequence: 0,
              candidateId: `CLASS:class:${document.id}:level:${document.level}`,
              spellId: document.id,
              source: { spellId: document.id, sourceKind: 'CLASS', sourceInstanceId: 'class' },
              spellLevel: document.level,
              castMode: 'SPELL_SLOT',
              castLevel: document.level,
              baseEntry: true,
              resourceOwnerKey: null,
              slotPoolCode: null
            },
            decision: {
              status: 'AVAILABLE',
              reasonCode: 'SPELL_SLOT_REMAINING',
              slotKey: `STANDARD:${document.level}`
            }
          })
        const warned = warnedEffectIds('SPELL', document)
        if (warned.length > 0) expect(cast, document.label).toThrow('does not compile')
        else expect(cast, document.label).not.toThrow()
      }
    },
    WHOLE_SRD_TIMEOUT_MS
  )
})
