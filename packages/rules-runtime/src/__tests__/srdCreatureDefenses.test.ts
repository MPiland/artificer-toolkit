import { SRD_CREATURE_STAT_BLOCKS } from '@artificer-toolkit/source-data/srd/creatures/stat-blocks.js'
import { conditionTypeId, damageTypeId } from '@artificer-toolkit/source-data/srd/spells/shared.js'
import { describe, expect, it } from 'vitest'

import { buildEncounterActorRuleFacts } from '../encounterActorRuleFacts.js'
import { buildMovementTarget } from '../encounterMovementTargets.js'
import { damageDefensesAgainstSource } from '../grantedDefenses.js'
import { projectEncounterActorFacts } from '../encounterProjection.js'
import { evaluateInstalledEncounterActors } from '../platformEncounterPolicy.js'
import { SRD, srdByLabel } from '../testing/dnd5eSrdCharacter.js'
import {
  CAMPAIGN_ID,
  SRD_SYSTEM_ID,
  srdCreatureActor,
  testUuid
} from '../testing/dnd5eSrdEncounter.js'

/**
 * RULES-9.T10: every SRD Creature, snapshotted and built as an Encounter target, meets each kind of
 * attack with exactly the defenses its stat block prints.
 */
const TRAITS = ['MAGICAL', 'SILVERED', 'ADAMANTINE'] as const
const ATTACKS = Array.from({ length: 2 ** TRAITS.length }, (_, bits) =>
  TRAITS.filter((_trait, index) => bits & (1 << index))
)

/** Each way damage arrives: an attack with every combination of traits, or no attack at all. */
const SOURCES = [
  ...ATTACKS.map((traits) => ({
    name: `${traits.join(' ') || 'plain'} attack`,
    traits,
    fromAttack: true
  })),
  { name: 'no attack', traits: [], fromAttack: false }
]

const sortedSet = (values: readonly string[]) => [...new Set(values)].sort()

describe("an SRD Creature's defenses as an Encounter target", () => {
  it('are those its stat block prints, against every kind of attack', () => {
    let limited = 0
    for (const [index, creature] of SRD.creatures.entries()) {
      const block = SRD_CREATURE_STAT_BLOCKS.get(creature.id)
      if (!block) throw new Error(`${creature.label} has no printed stat block.`)
      const target = buildMovementTarget({
        actor: srdCreatureActor({ id: testUuid(0xe400 + index), creature }),
        activeEffects: [],
        gameSystemId: SRD_SYSTEM_ID,
        campaignId: CAMPAIGN_ID,
        characterFacts: null
      })
      const printed = [
        ...(block.damageVulnerabilities ?? []).map((defense) => ({
          ...defense,
          kind: 'VULNERABILITY'
        })),
        ...(block.damageResistances ?? []).map((defense) => ({ ...defense, kind: 'RESISTANCE' })),
        ...(block.damageImmunities ?? []).map((defense) => ({ ...defense, kind: 'IMMUNITY' }))
        // The Archmage and the Rakshasa print one each that no attack trait decides (creatureStatBlockExceptions).
      ].filter((defense) => defense.bypassedBy || !defense.qualifier)
      limited += printed.filter((defense) => defense.bypassedBy).length

      for (const { name, traits, fromAttack } of SOURCES) {
        const met = damageDefensesAgainstSource({
          defenses: target.defenses,
          sourceDefenses: target.sourceDefenses,
          source: { creatureTypeIds: [], traits },
          fromAttack,
          sourceContentId: null
        })
        expect(
          sortedSet(met.map((defense) => `${defense.kind} ${defense.damageTypeId}`)),
          `${creature.label}, ${name}`
        ).toEqual(
          sortedSet(
            printed
              .filter(
                ({ bypassedBy }) =>
                  !bypassedBy ||
                  (fromAttack && !bypassedBy.some((trait) => (traits as string[]).includes(trait)))
              )
              .flatMap(({ kind, damageTypes }) =>
                damageTypes.map((code) => `${kind} ${damageTypeId(code)}`)
              )
          )
        )
      }
      expect(sortedSet(target.conditionImmunityIds), creature.label).toEqual(
        sortedSet((block.conditionImmunities ?? []).map(conditionTypeId))
      )
    }
    expect(limited).toBeGreaterThan(0)
    // Every SRD Creature is compiled and built once.
  }, 60_000)

  it('print on the GM stat block, whose feature list does not repeat them', () => {
    const lich = srdByLabel(SRD.creatures, 'Lich')
    const actor = srdCreatureActor({ id: testUuid(0xe3ff), creature: lich })
    const { source } = projectEncounterActorFacts(
      actor,
      evaluateInstalledEncounterActors({
        gameSystemId: SRD_SYSTEM_ID,
        facts: buildEncounterActorRuleFacts({ actors: [actor] })
      })
    )
    expect(source?.statBlock).toMatchObject({
      damageDefenses: [
        { kind: 'RESISTANCE', damageTypeIds: ['COLD', 'LIGHTNING', 'NECROTIC'].map(damageTypeId) },
        { kind: 'IMMUNITY', damageTypeIds: [damageTypeId('POISON')] },
        {
          kind: 'IMMUNITY',
          damageTypeIds: expect.arrayContaining(
            ['BLUDGEONING', 'PIERCING', 'SLASHING'].map(damageTypeId)
          ),
          restriction: { constraint: 'EXCLUDE', traits: ['MAGICAL'] }
        }
      ],
      conditionImmunities: expect.arrayContaining(
        ['CHARMED', 'EXHAUSTION', 'FRIGHTENED', 'PARALYZED', 'POISONED'].map(conditionTypeId)
      )
    })
    expect(source?.features).toHaveLength(lich.features.length - 1)
  })
})
