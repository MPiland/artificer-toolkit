import { describe, expect, it } from 'vitest'

import { discoverEncounterLegendaryResistanceCandidate } from '@artificer-toolkit/rules-runtime/encounterLegendaryResistanceDiscovery'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import {
  installedSrdCreature,
  srdActorRules,
  srdCreatureActor,
  srdDefinitions
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import {
  AUTHORING_SELECTION_KIND,
  GRANT_KIND,
  MODIFIER_KIND,
  MODIFIER_SCOPE_KIND,
  VALUE_DOMAIN_REGISTRY
} from '@artificer-toolkit/shared/core'
import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { getValueAtPath } from '@artificer-toolkit/shared/utils'
import { lich } from '@artificer-toolkit/source-data/srd/creatures/lich.js'
import { wolf } from '@artificer-toolkit/source-data/srd/creatures/wolf.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { normalizeNodeRuntimeValues } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/**
 * RULES-9.T3 (D245): turning a failed save into a success is a modifier an author picks on a
 * Feature with uses. No rule record is named. A homebrew Creature authored from the modifier and the
 * uses alone passes the creature node map as written and is offered the same choice the SRD Lich is.
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const ACTOR_ID = '00000000-0000-4000-8000-00000000d001'
const FEATURE_ID = '00000000-0000-4000-8000-00000000d002'

/** The creature the node map and the creature contract leave from what the author wrote. */
async function authored(creature: CreatureAuthored): Promise<CreatureAuthored> {
  const result = await normalizeNodeRuntimeValues(reader, {
    mapId: 'creature',
    systemId: srdSystemRecord.id,
    values: structuredClone(creature) as unknown as Record<string, unknown>
  })
  expect(result.clearedPaths).toEqual([])
  expect(getValueAtPath(result.values, ['features'])).toEqual(creature.features)
  creatureAuthoredDtoSchema.parse(result.values)
  return result.values as unknown as CreatureAuthored
}

function offered(creature: CreatureAuthored) {
  const actor = srdCreatureActor({ id: ACTOR_ID, creature })
  return discoverEncounterLegendaryResistanceCandidate({
    encounter: { gameSystemId: srdSystemRecord.id },
    targetActor: actor,
    actorRules: srdActorRules([actor]),
    definitions: srdDefinitions
  })
}

describe('turning a failed save into a success, authored as a modifier (RULES-9.T3, D245)', () => {
  it('names the modifier as an author reads it', () => {
    expect(VALUE_DOMAIN_REGISTRY.FAILED_SAVE_SUCCESS).toMatchObject({
      label: 'Turn a failed save into a success',
      description: 'When a save fails, spend one use to succeed instead.'
    })
  })

  it('keeps the SRD Lich exactly as authored, naming no rule record', async () => {
    const creature = await authored(installedSrdCreature(lich))
    expect(JSON.stringify(creature.features)).not.toContain('ruleDefinitionIds')
    expect(await offered(creature)).toMatchObject({ targetActorId: ACTOR_ID })
  })

  it('offers a homebrew Creature the choice from the modifier and its uses alone', async () => {
    const stubborn = {
      id: FEATURE_ID,
      label: 'Stubborn Hide (2/Day)',
      description: 'If the wolf fails a saving throw, it can choose to succeed instead.',
      order: 90,
      charges: {
        id: '00000000-0000-4000-8000-00000000d003',
        limitKind: 'FIXED_AMOUNT' as const,
        scalingKind: 'NONE' as const,
        resetKind: 'LONG_REST' as const,
        amount: 2
      },
      grants: {
        modifiers: [
          {
            id: '00000000-0000-4000-8000-00000000d004',
            order: 0,
            grantKind: GRANT_KIND.MODIFIER_GRANT,
            selectionKind: AUTHORING_SELECTION_KIND.GRANTED,
            scope: MODIFIER_SCOPE_KIND.GLOBAL,
            modifierKind: MODIFIER_KIND.ENABLE,
            valueDomainCode: 'FAILED_SAVE_SUCCESS' as const,
            domain: {}
          }
        ]
      }
    }
    const base = installedSrdCreature(wolf)
    expect(await offered(base)).toBeNull()
    const creature = await authored({
      ...base,
      label: 'Stubborn Wolf',
      features: [...(base.features ?? []), stubborn]
    })
    expect(await offered(creature)).toMatchObject({
      targetActorId: ACTOR_ID,
      ownerFeatureId: FEATURE_ID
    })
  })
})
