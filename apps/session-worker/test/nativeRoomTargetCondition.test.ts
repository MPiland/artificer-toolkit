import {
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import { SRD_CONDITION_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { actionRoom, biteWolf } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readActorConditionIds, readActorHitPoints, readRoomHistory } from './roomHistoryReads.js'
import { seededSrdCreature } from './seededSrdCreature.js'

const SOURCE_ID = testUuid(0x7b0)
const TARGET_ID = testUuid(0x7b1)

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

const poisoned = SRD_CONDITION_TYPES.find(({ code }) => code === 'POISONED')!.id

/**
 * A homebrew Wolf whose Bite deals 1 damage and poisons for 10 rounds, and deals 3 more to a
 * target that is already poisoned.
 */
function poisonHunter(bite: 'ATTACK' | 'SAVE') {
  const wolf = biteWolf(bite)
  return creatureAuthoredDtoSchema.parse({
    ...wolf,
    features: wolf.features?.map((feature) =>
      feature.label !== 'Bite'
        ? feature
        : {
            ...feature,
            effects: feature.effects?.map((effect) => ({
              ...effect,
              paths: effect.paths.flatMap((path): object[] => {
                if (path.selectionKind !== 'FIXED') return [path]
                const [damage] = path.results[0].outcomes
                if (damage?.effectKind !== 'DAMAGE') throw new Error('Expected Bite damage.')
                return [
                  {
                    ...path,
                    groupType: 'SEQUENTIAL' as const,
                    results: [
                      {
                        ...path.results[0],
                        resultKind: 'SEQUENCE' as const,
                        duration: {
                          id: testUuid(0x7b2),
                          durationKind: 'ROUND' as const,
                          amount: 10
                        },
                        outcomes: [
                          damage,
                          {
                            id: testUuid(0x7b3),
                            effectKind: 'CONDITION' as const,
                            conditionId: poisoned
                          }
                        ]
                      }
                    ]
                  },
                  {
                    ...path,
                    id: testUuid(0x7b4),
                    order: path.order + 1,
                    results: [
                      {
                        ...path.results[0],
                        id: testUuid(0x7b5),
                        outcomes: [{ ...damage, id: testUuid(0x7b6), amount: 3 }]
                      }
                    ],
                    restrictions: {
                      id: testUuid(0x7b7),
                      groups: [
                        {
                          id: testUuid(0x7b8),
                          order: 0,
                          contexts: [
                            {
                              id: testUuid(0x7b9),
                              order: 0,
                              subject: 'CREATURE' as const,
                              conditions: [
                                {
                                  id: testUuid(0x7ba),
                                  order: 0,
                                  kind: 'PREDICATE' as const,
                                  constraint: 'INCLUDE' as const,
                                  predicateCode: 'CREATURE_CONDITION' as const,
                                  authoringModeKind: 'SELECTED' as const,
                                  conditionIds: [poisoned]
                                }
                              ]
                            }
                          ]
                        }
                      ]
                    }
                  }
                ]
              })
            }))
          }
    )
  })
}

describe('extra damage against a poisoned target in the room (RULES-11.1)', () => {
  it.each([
    // The Wolf's d20 hits on a 15; the Ogre's Dexterity save fails on a 1.
    { bite: 'ATTACK' as const, face: 14 },
    { bite: 'SAVE' as const, face: 0 }
  ])(
    'a Bite $bite adds it only once an earlier Bite has poisoned the target',
    async ({ bite, face }) => {
      const wolf = poisonHunter(bite)
      const ogre = seededSrdCreature('Ogre')
      const room = await actionRoom({
        actors: [
          srdCreatureActor({ id: SOURCE_ID, creature: wolf }),
          srdCreatureActor({ id: TARGET_ID, creature: ogre })
        ],
        ownerFeatureId: creatureFeature(wolf, 'Bite').id,
        autoRoll: 'GAME_MASTER',
        rolls: [face, face]
      })
      const biteOgre = async () => {
        const { answer } = await room.startAction(TARGET_ID)
        expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
        const history = await readRoomHistory(room.room.base.stub)
        return {
          hitPoints: readActorHitPoints(history, TARGET_ID),
          conditions: readActorConditionIds(history, TARGET_ID)
        }
      }

      expect(await biteOgre()).toEqual({ hitPoints: ogre.hitPoints - 1, conditions: [poisoned] })

      await room.advanceTurn()
      await room.advanceTurn()
      expect(await biteOgre()).toEqual({ hitPoints: ogre.hitPoints - 5, conditions: [poisoned] })
    }
  )
})
