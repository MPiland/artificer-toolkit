import { makeFunctionReference } from 'convex/server'
import type {
  CreateEncounterBlueprintInputDto,
  CreateEncounterInputDto,
  EncounterBlueprintDto,
  EncounterGmProjectionDto
} from '@artificer-toolkit/schema/api/encounters'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import { SRD_CONTENT_SOURCE } from '@artificer-toolkit/source-data/srd/catalogue.js'
import { SRD_RULE_STATE_DEFINITIONS } from '@artificer-toolkit/source-data/srd/ruleState.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { SRD_MOVEMENT_REACTION_DEFINITIONS } from '@artificer-toolkit/source-data/srd/movementReaction.js'
import { api, internal } from '../../convex/_generated/api'
import { sourceImportBatches } from '../../convex/content/importBatches'
import { setupReactionMovementScene } from './automaticSceneMovement'
import { setupCharacterRun } from './encounterCharacter'
import { conditionReactionCreature } from './movementReactionEffects'
import { importedSubject, importSeededSubjects } from './publication'
import { activateFixtureRun } from './activeInitiative'

const createBlueprint = makeFunctionReference<
  'mutation',
  CreateEncounterBlueprintInputDto,
  EncounterBlueprintDto
>('encounters/blueprints:create')
const createRun = makeFunctionReference<
  'mutation',
  CreateEncounterInputDto,
  EncounterGmProjectionDto
>('encounters/runs:create')

/** A Character mover and a Creature condition-reaction source for public Scene journeys. */
export async function setupMovementReactionCharacterEffects(withSecondReactor = false) {
  const base = await setupCharacterRun()
  const frightened = srdSystemRecord.conditionTypes.find(
    (condition) => condition.code === 'FRIGHTENED'
  )
  if (!frightened) throw new Error('Character reaction condition fixture requires Frightened.')
  await base.player.caller.mutation(api.characters.sheetCommands.execute, {
    id: base.character.id,
    command: {
      type: 'ADD_CONDITION',
      commandId: crypto.randomUUID(),
      expectedVersion: base.characterStreamVersion,
      conditionTypeId: frightened.id,
      notes: 'Sheet condition survives reaction effect'
    }
  })
  await base.owner.caller.mutation(api.campaigns.gmWrites.saveCondition, {
    campaignId: base.campaign.id,
    characterId: base.character.id,
    conditionTypeId: frightened.id,
    visibility: 'VISIBLE',
    expectedVersion: 0,
    notes: 'Campaign condition survives reaction effect'
  })
  for (const batch of sourceImportBatches([
    ...SRD_RULE_STATE_DEFINITIONS,
    ...SRD_MOVEMENT_REACTION_DEFINITIONS
  ]))
    await base.t.mutation(internal.content.import.importDefinitions, {
      contentSourceId: SRD_CONTENT_SOURCE.id,
      definitions: batch
    })

  const source = conditionReactionCreature()
  const creatures = Array.from({ length: withSecondReactor ? 2 : 1 }, () =>
    creatureAuthoredDtoSchema.parse({ ...source, id: crypto.randomUUID() })
  )
  await importSeededSubjects(base.t, {
    contentSourceId: SRD_CONTENT_SOURCE.id,
    subjects: creatures.map((creature) =>
      importedSubject({ ...creature, subjectKind: 'CREATURE', document: creature })
    )
  })

  const blueprint = await base.owner.caller.mutation(createBlueprint, {
    gameSystemId: base.campaign.gameSystemId,
    name: 'Character movement reaction condition fixture',
    commandId: crypto.randomUUID(),
    enemies: creatures.map((creature) => ({ kind: 'CREATURE' as const, sourceId: creature.id }))
  })
  const run = await base.owner.caller.mutation(createRun, {
    campaignId: base.campaign.id,
    blueprintId: blueprint.id,
    commandId: crypto.randomUUID()
  })
  const reactors: EncounterGmProjectionDto['actors'] = []
  for (const creature of creatures) {
    const reactor = run.actors.find(
      (actor) => actor.kind === 'CREATURE' && actor.sourceId === creature.id
    )
    if (!reactor) throw new Error('Character movement reaction actors are unavailable.')
    reactors.push(reactor)
  }
  const mover = run.actors.find((actor) => actor.kind === 'CHARACTER')
  if (!mover) throw new Error('Character movement reaction actors are unavailable.')

  await base.t.run((ctx) =>
    activateFixtureRun(ctx, run.id, {
      automationMode: 'ASSISTED',
      round: 1,
      currentActorId: reactors[0]!.id
    })
  )

  return setupReactionMovementScene(
    { ...base, other: base.player, run, reactors, mover },
    [reactors[0]!, mover, ...reactors.slice(1)],
    reactors.map((_, index) => 50 + index * 100),
    [
      { x: 150, y: 50 },
      { x: 250 + reactors.length * 100, y: 50 }
    ]
  )
}
