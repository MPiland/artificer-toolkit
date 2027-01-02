import {
  FEATURE_ATTRIBUTE_OPTIONS,
  FEATURE_HOLDERS,
  FEATURE_SECTION_OPTIONS,
  type FeatureHolder
} from '#core'
import {
  AUTHORING_ACTION_PRESENTATIONS,
  AUTHORING_EXPOSURE,
  buildNodeMap,
  ARRANGED_COLLECTION_AUTHORING,
  type NodeMap,
  SYSTEM_FIELD_AUTHORING
} from '#utils'
import type { FacetAuthored, FeatureAuthored, FeatureOptionChoice } from '#authored'
import {
  EFFECT_NODE_MAP,
  CHARGE_NODE_MAP,
  CREATURE_FEATURE_GRANTS_NODE_MAP,
  FACET_PLACE_NODE_MAPS,
  FEATURE_GRANTS_NODE_MAP,
  DETAIL_NODE_MAP
} from '#maps'
import { ATTACK_SLOT_SET_NODE_MAP } from './attackSlots.js'
import { CREATURE_OPTION_NODE_MAP, OPTION_NODE_MAP, VEHICLE_OPTION_NODE_MAP } from './option.js'
import { FEATURE_EFFECT_NODE_MAP, VEHICLE_EFFECT_NODE_MAP } from './effect.js'
import { FEATURE_ROLL_DEFINITION_NODE_MAP } from './rollDefinition.js'

const optionChoice = buildNodeMap<FeatureOptionChoice>()
const FEATURE_OPTION_CHOICE_NODE_MAP = optionChoice.define(
  'featureOptionChoice',
  ({ map, nodes }) => {
    const { number } = nodes

    map
      .set('level', number(['level'], 'Level'))
      .set('count', number(['count'], 'Count'))
      .set('replaceCount', number(['replaceCount'], 'Replace Count'))
  }
)

const feature = buildNodeMap<FeatureAuthored>()

const FEATURE_STEPS = {
  basics: {
    id: 'basics',
    label: 'Basic Info',
    description: 'Define this feature and how often it can be used.',
    order: 10
  },
  effects: {
    id: 'effects',
    label: 'Effects',
    description: 'Configure the outcomes this feature produces.',
    order: 20
  },
  grants: {
    id: 'grants',
    label: 'Grants',
    description: 'Add the benefits this feature provides.',
    order: 30
  },
  options: {
    id: 'options',
    label: 'Options',
    description: 'Define selectable variants of this feature.',
    order: 40
  }
} as const

const FEATURE_BASICS_SECTIONS = {
  basics: {
    id: 'basics',
    label: 'Basic Info',
    description: 'The name, description and labels that identify this.',
    order: 10,
    step: FEATURE_STEPS.basics
  }
} as const

const FEATURE_SECTIONS = {
  basics: FEATURE_BASICS_SECTIONS.basics,
  effects: { id: 'effects', label: 'Effects', order: 10, step: FEATURE_STEPS.effects },
  usage: {
    id: 'usage',
    label: 'Usage',
    description: 'How often this can be used and what it costs.',
    order: 20,
    step: FEATURE_STEPS.basics
  },
  restrictions: {
    id: 'restrictions',
    label: 'Restrictions',
    order: 30,
    step: FEATURE_STEPS.basics
  },
  grants: { id: 'grants', label: 'Grants', order: 10, step: FEATURE_STEPS.grants },
  options: { id: 'options', label: 'Options', order: 10, step: FEATURE_STEPS.options }
} as const

export const FEATURE_BASICS_NODE_MAP = feature.define('featureBasics', ({ map, nodes }) => {
  const { text, richText, number } = nodes

  map
    .set(
      'label',
      text(['label'], 'Name', {
        section: FEATURE_BASICS_SECTIONS.basics,
        order: 10,
        requiredIf: true
      })
    )
    .set(
      'description',
      richText(['description'], 'Description', {
        section: FEATURE_BASICS_SECTIONS.basics,
        order: 20
      })
    )
    .set(
      'order',
      number(['order'], 'Order', {
        ...SYSTEM_FIELD_AUTHORING,
        section: FEATURE_BASICS_SECTIONS.basics,
        order: 30
      })
    )
})

/**
 * The Feature editor. A Creature's also authors versatile grips and option action references, and a
 * Creature's or a Vehicle's leaves out what nothing reads for it (`FEATURE_HOLDERS`).
 */
function defineFeatureNodeMap(mapId: string, holder?: FeatureHolder) {
  return feature.define(mapId, ({ map, nodes, logic, cond }) => {
    const { text, richText, selectMulti, selectSingle, groupArray, groupObject, number } = nodes
    const local = cond.local()
    // System-owned, not hidden: what no form shows keeps its stored value, and a hidden field may not.
    const offersActions = !holder || FEATURE_HOLDERS[holder].offersActions
    const exposure = offersActions ? AUTHORING_EXPOSURE.AUTHOR : AUTHORING_EXPOSURE.SYSTEM
    // With no charges to author there is no usage to name: the rolls join the basics.
    const basics = offersActions
      ? FEATURE_SECTIONS.basics
      : {
          ...FEATURE_SECTIONS.basics,
          step: { ...FEATURE_STEPS.basics, description: 'Define this feature.' }
        }
    const usage = offersActions ? FEATURE_SECTIONS.usage : basics

    map
      .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
      .set('label', text(['label'], 'Name', { section: basics, order: 10, requiredIf: true }))
      .set('description', richText(['description'], 'Description', { section: basics, order: 20 }))
      .set(
        'availableAtLevel',
        number(['availableAtLevel'], 'Available At Level', {
          section: basics,
          order: 30
        })
      )
      .set(
        'section',
        selectSingle(
          ['section'],
          'Section',
          {
            kind: 'INLINE_OPTIONS',
            options: FEATURE_SECTION_OPTIONS
          },
          { section: basics, order: 35 }
        )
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
          { section: basics, order: 40, authoring: { exposure, quiet: true } }
        )
      )
      .set(
        'details',
        groupArray(['details'], 'Extra Text', () => DETAIL_NODE_MAP, {
          description:
            'Named blocks of extra text shown with this feature, such as a table or a sidebar.',
          presentation: 'inline',
          section: basics,
          order: 50
        })
      )
      .set(
        'order',
        number(['order'], 'Order', {
          ...SYSTEM_FIELD_AUTHORING,
          section: basics,
          order: 60
        })
      )
    const effects = {
      presentation: 'branch',
      section: FEATURE_SECTIONS.effects,
      order: 10,
      authoring: { ...ARRANGED_COLLECTION_AUTHORING, exposure }
    } as const
    map.set(
      'effects',
      holder === 'CREATURE'
        ? groupArray(['effects'], 'Effects', () => FEATURE_EFFECT_NODE_MAP, effects)
        : groupArray(
            ['effects'],
            'Effects',
            () => (holder ? VEHICLE_EFFECT_NODE_MAP : EFFECT_NODE_MAP),
            effects
          )
    )
    if (holder === 'CREATURE')
      map.set(
        'attackSlots',
        groupObject(['attackSlots'], 'Attack Slots', () => ATTACK_SLOT_SET_NODE_MAP, {
          description: 'Splits this action into separate attacks, each with its own attack roll.',
          presentation: 'branch',
          section: FEATURE_SECTIONS.effects,
          order: 5,
          authoring: {
            actions: [
              {
                type: 'collection.add',
                label: 'Add Attack Slots',
                presentation: AUTHORING_ACTION_PRESENTATIONS.button
              }
            ]
          }
        })
      )
    // The grant fold gates a Character's feature by these; any other holder always has its own.
    if (!holder)
      map.set(
        'restrictions',
        groupObject(
          ['restrictions'],
          'Restrictions',
          () => FACET_PLACE_NODE_MAPS.FEATURE as NodeMap<FacetAuthored>,
          {
            description:
              'Conditions that must be true for this to apply, such as a creature type or a worn item.',
            presentation: 'inline',
            section: FEATURE_SECTIONS.restrictions,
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
          }
        )
      )
    map
      .set(
        'rollDefinitions',
        groupArray(['rollDefinitions'], 'Rolls', () => FEATURE_ROLL_DEFINITION_NODE_MAP, {
          description: 'Dice this feature rolls for its effects to use.',
          presentation: 'inline',
          section: usage,
          order: 70
        })
      )
      .set(
        'charges',
        groupObject(['charges'], 'Charges', () => CHARGE_NODE_MAP, {
          description: 'How many times this can be used, and when the uses come back.',
          presentation: 'inline',
          section: usage,
          order: 80,
          authoring: { exposure },
          // Compile reads held charges with or without the attribute (Relentless Rage).
          showIf: logic.or([
            local.field(['attributes']).contains(['LIMITED_USE']),
            local.holds(['charges'])
          ])
        })
      )
    if (holder !== 'VEHICLE')
      map.set(
        'grants',
        groupObject(
          ['grants'],
          'Grants',
          () => (holder ? CREATURE_FEATURE_GRANTS_NODE_MAP : FEATURE_GRANTS_NODE_MAP),
          {
            description:
              'What the holder gains while they have this, such as proficiencies, senses or spells.',
            presentation: 'branch',
            section: FEATURE_SECTIONS.grants,
            order: 10
          }
        )
      )
    map
      .set(
        'optionChoices',
        groupArray(['optionChoices'], 'Choices', () => FEATURE_OPTION_CHOICE_NODE_MAP, {
          description: 'A choice the holder makes from a list of options when they gain this.',
          presentation: 'branch',
          section: FEATURE_SECTIONS.options,
          order: 10,
          authoring: { exposure }
        })
      )
      .set(
        'options',
        groupArray(
          ['options'],
          'Options',
          () => {
            if (holder === 'CREATURE') return CREATURE_OPTION_NODE_MAP
            return holder ? VEHICLE_OPTION_NODE_MAP : OPTION_NODE_MAP
          },
          {
            presentation: 'branch',
            section: FEATURE_SECTIONS.options,
            order: 20,
            authoring: { ...ARRANGED_COLLECTION_AUTHORING, exposure }
          }
        )
      )
  })
}

export const FEATURE_NODE_MAP = defineFeatureNodeMap('feature')
export const CREATURE_FEATURE_NODE_MAP = defineFeatureNodeMap('creatureFeature', 'CREATURE')
export const VEHICLE_FEATURE_NODE_MAP = defineFeatureNodeMap('vehicleFeature', 'VEHICLE')
