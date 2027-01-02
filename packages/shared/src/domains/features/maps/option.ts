import type { FeatureOptionActionReferenceAuthored, OptionAuthored } from '#authored'
import { FEATURE_ATTRIBUTE_OPTIONS, type FeatureHolder } from '#core'
import {
  EFFECT_NODE_MAP,
  CHARGE_NODE_MAP,
  FACET_PLACE_NODE_MAPS,
  FEATURE_GRANTS_NODE_MAP,
  DETAIL_NODE_MAP
} from '#maps'
import {
  AUTHORING_ACTION_PRESENTATIONS,
  buildNodeMap,
  ARRANGED_COLLECTION_AUTHORING,
  SYSTEM_FIELD_AUTHORING
} from '#utils'
import { FEATURE_EFFECT_NODE_MAP, VEHICLE_EFFECT_NODE_MAP } from './effect.js'
import { FEATURE_ROLL_DEFINITION_NODE_MAP } from './rollDefinition.js'

const actionReference = buildNodeMap<FeatureOptionActionReferenceAuthored>()

/** A Legendary option that runs another of the Creature's actions at its charge cost (D51). */
const OPTION_ACTION_REFERENCE_NODE_MAP = actionReference.define(
  'featureOptionActionReference',
  ({ map, nodes }) => {
    map
      .set(
        'featureId',
        nodes.selectSingle(['featureId'], 'Action', {
          kind: 'LOCAL_COLLECTION',
          rootCollectionPath: ['features'],
          valuePath: ['id'],
          labelPath: ['label']
        })
      )
      .set(
        'chargeCost',
        nodes.number(['chargeCost'], 'Charge Cost', { constraints: { minimum: 1 } })
      )
  }
)

const option = buildNodeMap<OptionAuthored>()

const OPTION_STEPS = {
  basics: {
    id: 'basics',
    label: 'Basic Info',
    description: 'Define this option and how often it can be used.',
    order: 10
  },
  effects: {
    id: 'effects',
    label: 'Effects',
    description: 'Configure the outcomes this option produces.',
    order: 20
  },
  grants: {
    id: 'grants',
    label: 'Grants',
    description: 'Add the benefits this option provides.',
    order: 30
  }
} as const

const OPTION_SECTIONS = {
  basics: {
    id: 'basics',
    label: 'Basic Info',
    description: 'The name, description and labels that identify this.',
    order: 10,
    step: OPTION_STEPS.basics
  },
  effects: { id: 'effects', label: 'Effects', order: 10, step: OPTION_STEPS.effects },
  usage: {
    id: 'usage',
    label: 'Usage',
    description: 'How often this can be used and what it costs.',
    order: 20,
    step: OPTION_STEPS.basics
  },
  restrictions: {
    id: 'restrictions',
    label: 'Restrictions',
    order: 30,
    step: OPTION_STEPS.basics
  },
  grants: { id: 'grants', label: 'Grants', order: 10, step: OPTION_STEPS.grants }
} as const

/**
 * The option editor. A Creature option also names a versatile attack's grip and may run another of
 * its Creature's actions (D51, D57); no other subject authors either. A Creature's or a Vehicle's
 * leaves out the grants and restrictions, which nothing reads for it (`FEATURE_HOLDERS`).
 */
function defineOptionNodeMap(mapId: string, holder?: FeatureHolder) {
  return option.define(mapId, ({ map, nodes, logic, cond }) => {
    const { text, richText, selectMulti, groupArray, groupObject, number } = nodes
    const local = cond.local()

    map
      .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
      .set('label', text(['label'], 'Label', { section: OPTION_SECTIONS.basics, order: 10 }))
      .set(
        'description',
        richText(['description'], 'Description', { section: OPTION_SECTIONS.basics, order: 20 })
      )
      .set(
        'attributes',
        selectMulti(
          ['attributes'],
          'Attributes',
          {
            kind: 'INLINE_OPTIONS',
            options: FEATURE_ATTRIBUTE_OPTIONS
          },
          { section: OPTION_SECTIONS.basics, order: 30, authoring: { quiet: true } }
        )
      )
      .set(
        'details',
        groupArray(['details'], 'Extra Text', () => DETAIL_NODE_MAP, {
          description:
            'Named blocks of extra text shown with this option, such as a table or a sidebar.',
          presentation: 'inline',
          section: OPTION_SECTIONS.basics,
          order: 40
        })
      )
      .set(
        'order',
        number(['order'], 'Order', {
          ...SYSTEM_FIELD_AUTHORING,
          section: OPTION_SECTIONS.basics,
          order: 50
        })
      )
    const effects = {
      presentation: 'branch',
      section: OPTION_SECTIONS.effects,
      order: 10,
      authoring: ARRANGED_COLLECTION_AUTHORING
    } as const
    if (holder === 'CREATURE')
      map
        .set(
          'actionReference',
          groupObject(['actionReference'], 'Runs Action', () => OPTION_ACTION_REFERENCE_NODE_MAP, {
            presentation: 'inline',
            section: OPTION_SECTIONS.effects,
            order: 5,
            authoring: {
              actions: [
                {
                  type: 'collection.add',
                  label: 'Add',
                  presentation: AUTHORING_ACTION_PRESENTATIONS.button
                }
              ]
            }
          })
        )
        .set(
          'effects',
          groupArray(['effects'], 'Effects', () => FEATURE_EFFECT_NODE_MAP, effects)
        )
    else
      map.set(
        'effects',
        groupArray(
          ['effects'],
          'Effects',
          () => (holder ? VEHICLE_EFFECT_NODE_MAP : EFFECT_NODE_MAP),
          effects
        )
      )
    // Builder offers a Character its options by these; any other holder has every one.
    if (!holder)
      map.set(
        'restrictions',
        groupObject(['restrictions'], 'Restrictions', () => FACET_PLACE_NODE_MAPS.FEATURE_OPTION, {
          description:
            'Conditions that must be true for this to apply, such as a creature type or a worn item.',
          presentation: 'inline',
          section: OPTION_SECTIONS.restrictions,
          order: 30,
          authoring: {
            actions: [
              {
                type: 'collection.add',
                label: 'Add',
                presentation: AUTHORING_ACTION_PRESENTATIONS.button
              }
            ]
          }
        })
      )
    map
      .set(
        'rollDefinitions',
        groupArray(['rollDefinitions'], 'Rolls', () => FEATURE_ROLL_DEFINITION_NODE_MAP, {
          description: 'Dice this option rolls for its effects to use.',
          presentation: 'inline',
          section: OPTION_SECTIONS.usage,
          order: 10
        })
      )
      .set(
        'charges',
        groupObject(['charges'], 'Charges', () => CHARGE_NODE_MAP, {
          description: 'How many times this can be used, and when the uses come back.',
          presentation: 'inline',
          section: OPTION_SECTIONS.usage,
          order: 20,
          // Compile reads held charges with or without the attribute (Relentless Rage).
          showIf: logic.or([
            local.field(['attributes']).contains(['LIMITED_USE']),
            local.holds(['charges'])
          ])
        })
      )
    if (!holder)
      map.set(
        'grants',
        groupObject(['grants'], 'Grants', () => FEATURE_GRANTS_NODE_MAP, {
          description:
            'What the holder gains while they have this, such as proficiencies, senses or spells.',
          presentation: 'branch',
          section: OPTION_SECTIONS.grants,
          order: 10
        })
      )
  })
}

export const OPTION_NODE_MAP = defineOptionNodeMap('option')
export const CREATURE_OPTION_NODE_MAP = defineOptionNodeMap('creatureOption', 'CREATURE')
export const VEHICLE_OPTION_NODE_MAP = defineOptionNodeMap('vehicleOption', 'VEHICLE')
