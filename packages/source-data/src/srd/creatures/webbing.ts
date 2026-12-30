import {
  ACTIVATION_CODE,
  EFFECT_KIND,
  type ActorRelationshipAuthored,
  type ActorRelationshipModuleAuthored,
  type ManualAdjudicationAuthored
} from '@artificer-toolkit/shared'
import { MANUAL_ADJUDICATION_REASON } from '@artificer-toolkit/shared/core'
import { conditionTypeId } from '../equipment/shared.js'
import type { SizeCode } from '../sizes.js'
import { SRD_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import { grappleId } from './shared.js'

/**
 * A web attack's hit: "restrained by webbing. As an action, the restrained target can make a DC N
 * Strength check, bursting the webbing on a success", with the printed size limit. The webbing
 * holds without its spinner, as a thrown net does. Destroying the webbing has no generic option,
 * so that sentence is a GM ruling. It takes the IDs `grappleId(creatureIndex, 1..6)`.
 */
export function webbingOutcomes(
  creatureIndex: number,
  input: { escapeDc: number; largestTarget?: SizeCode; destroyedRuling: string }
): [ActorRelationshipAuthored, ManualAdjudicationAuthored] {
  const id = (offset: number) => grappleId(creatureIndex, offset)
  const modules: ActorRelationshipModuleAuthored[] = [
    ...(input.largestTarget
      ? [
          {
            id: id(2),
            order: 0,
            kind: 'TARGET_SIZE_RANGE' as const,
            sizeRange: { maximumSizeCode: input.largestTarget }
          }
        ]
      : []),
    {
      id: id(3),
      order: 0,
      kind: 'ESCAPE_CHECK',
      activation: { code: ACTIVATION_CODE.ACTION, amount: 1 },
      checks: { skillIds: [], abilityDefinitionIds: [SRD_ABILITY_DEFINITION_IDS.STRENGTH] },
      dc: { kind: 'FIXED', value: input.escapeDc },
      actorKinds: ['TARGET']
    },
    { id: id(4), order: 0, kind: 'SOURCE_INDEPENDENT_HOLD' }
  ]
  return [
    {
      id: id(1),
      effectKind: EFFECT_KIND.ACTOR_RELATIONSHIP,
      // The stat block prints no limit: every web is its own strand, so the cap is never the rule.
      heldAtOnce: 20,
      modules: modules.map((module, order) => ({ ...module, order: order + 1 })),
      conditions: [
        {
          id: id(5),
          effectKind: EFFECT_KIND.CONDITION,
          conditionId: conditionTypeId('RESTRAINED')
        }
      ]
    },
    {
      id: id(6),
      effectKind: EFFECT_KIND.MANUAL_ADJUDICATION,
      label: 'Webbing destroyed',
      reasonCode: MANUAL_ADJUDICATION_REASON.GM_CHOICE,
      instructions: input.destroyedRuling
    }
  ]
}
