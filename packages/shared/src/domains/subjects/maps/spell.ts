import { CASTING_TIME_UNIT_OPTIONS, SPELL_COMPONENT_OPTIONS, SPELL_ATTRIBUTE_OPTIONS } from '#core'
import {
  buildNodeMap,
  ARRANGED_COLLECTION_AUTHORING,
  SYSTEM_FIELD_AUTHORING,
  type NodeMap
} from '#utils'
import { EFFECT_NODE_MAP, INVOCATION_NODE_MAP } from '#maps'
import type { SpellAuthored, SpellEffectAuthored, CastingTimeAuthored } from '#authored'

const SPELL_SECTIONS = {
  basics: { id: 'basics', label: 'Basic Info', order: 10 },
  casting: { id: 'casting', label: 'School and components', order: 20 },
  relationships: { id: 'relationships', label: 'Relationships', order: 30 },
  effects: { id: 'effects', label: 'Effects', order: 40 }
} as const

const SPELL_LEVEL_OPTIONS = [
  { code: '0', label: 'Cantrip' },
  ...Array.from({ length: 9 }, (_, index) => ({
    code: String(index + 1),
    label: `Level ${index + 1}`
  }))
]

const castingTimeNode = buildNodeMap<CastingTimeAuthored>()
export const CASTING_TIME_NODE_MAP = castingTimeNode.define(
  'castingTime',
  ({ map, nodes, cond, logic }) => {
    map.clearWhenHidden(['amount', 'reactionText'])
    const { selectSingle, number, text } = nodes
    const local = cond.local()
    const isTimed = logic.or([local.field(['unit']).eq('MINUTE'), local.field(['unit']).eq('HOUR')])
    map
      .set(
        'unit',
        selectSingle(
          ['unit'],
          'Casting time',
          {
            kind: 'INLINE_OPTIONS',
            options: CASTING_TIME_UNIT_OPTIONS
          },
          { order: 1, requiredIf: true }
        )
      )
      .set(
        'amount',
        number(['amount'], 'How many', {
          description: 'The number of minutes or hours the spell takes to cast.',
          constraints: { minimum: 1 },
          order: 2,
          requiredIf: isTimed,
          showIf: isTimed
        })
      )
      .set(
        'reactionText',
        text(['reactionText'], 'When it can be cast', {
          description:
            'What the caster reacts to, as the spell prints it: "which you take when you are hit by an attack". Shown to players. It does not decide when the spell is offered.',
          order: 3,
          showIf: local.field(['unit']).eq('REACTION')
        })
      )
  }
)

const spellInvocation = buildNodeMap<SpellEffectAuthored['invocation']>()
const spellEffect = buildNodeMap<SpellEffectAuthored>()

/** The shared invocation editor, whose "Action used" a spell's casting effect leaves blank (D243). */
const SPELL_INVOCATION_NODE_MAP = spellInvocation.define(
  'spellInvocation',
  ({ map, cond, logic }) => {
    const { activation, reactionTrigger, savingThrow, ...rest } =
      INVOCATION_NODE_MAP.nodes as NodeMap<SpellEffectAuthored['invocation']>['nodes']
    if (!activation || !reactionTrigger?.showIf || !savingThrow)
      throw new Error('The invocation map has no activation, reaction trigger or saving throw.')
    const local = cond.local()
    map
      .merge(rest)
      .set('reactionTrigger', {
        ...reactionTrigger,
        // A casting effect states no action: it is a reaction when the casting time is one.
        showIf: logic.or([
          reactionTrigger.showIf,
          logic.and([
            local.field(['kind']).eq('ACTION'),
            local.field(['activation', 'code']).empty(),
            logic.not(local.field(['triggerCode']).eq('CHECK')),
            cond.ancestor<SpellAuthored>(2).field(['castingTime', 'unit']).eq('REACTION')
          ])
        ])
      })
      .set('activation', {
        ...activation,
        requiredIf: undefined,
        description:
          "Leave blank when this happens as the spell is cast: it then takes the spell's casting time. Set it only for something the caster does on a later turn."
      })
      .set('savingThrow', {
        ...savingThrow,
        requiredIf: cond.local().field(['triggerCode']).eq('SAVING_THROW')
      })
  },
  INVOCATION_NODE_MAP.authoring
)

const SPELL_EFFECT_NODE_MAP = spellEffect.define(
  'spellEffect',
  ({ map }) => {
    const { invocation, paths, ...rest } =
      EFFECT_NODE_MAP.nodes as NodeMap<SpellEffectAuthored>['nodes']
    if (invocation?.kind !== 'GROUP' || invocation.groupKind !== 'OBJECT' || !paths)
      throw new Error('The effect map has no invocation group or outcome paths.')
    map
      .merge(rest)
      .set('invocation', { ...invocation, nodes: () => SPELL_INVOCATION_NODE_MAP })
      // Every spell Effect has at least one outcome path.
      .set('paths', { ...paths, requiredIf: true })
  },
  EFFECT_NODE_MAP.authoring
)

// Spell Node Map - Complete map with ALL SpellAuthored properties
const spellNode = buildNodeMap<SpellAuthored>()
export const SPELL_NODE_MAP = spellNode.define('spell', ({ map, nodes, data, cond }) => {
  const { text, richText, selectMulti, selectNumber, selectSingle, groupObject, groupArray } = nodes
  const { table } = data
  const local = cond.local()
  map
    .set('kind', text(['kind'], 'Kind', { authoring: { exposure: 'system' } }))
    .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
    .set(
      'label',
      text(['label'], 'Name', {
        section: SPELL_SECTIONS.basics,
        order: 10,
        requiredIf: true
      })
    )
    .set(
      'description',
      richText(['description'], 'Description', { section: SPELL_SECTIONS.basics, order: 20 })
    )
    .set(
      'level',
      selectNumber(
        ['level'],
        'Level',
        { kind: 'INLINE_OPTIONS', options: SPELL_LEVEL_OPTIONS },
        {
          description: 'The lowest spell slot that can cast it. Cantrips use none.',
          requiredIf: true,
          constraints: { minimum: 0, maximum: 9 },
          section: SPELL_SECTIONS.basics,
          order: 30
        }
      )
    )
    .set(
      'materialDescription',
      richText(['materialDescription'], 'Material Description', {
        section: SPELL_SECTIONS.casting,
        order: 40,
        showIf: local.field(['components']).contains(['MATERIAL']),
        hiddenBehavior: 'CLEAR'
      })
    )
    .set('userId', text(['userId'], 'User ID'))
    .set('systemId', text(['systemId'], 'System ID'))
    .set(
      'attributes',
      selectMulti(
        ['attributes'],
        'Attributes',
        {
          kind: 'INLINE_OPTIONS',
          options: SPELL_ATTRIBUTE_OPTIONS
        },
        {
          description: 'Special rules it follows, such as concentration or ritual casting.',
          section: SPELL_SECTIONS.casting,
          order: 20
        }
      )
    )
    .set(
      'components',
      selectMulti(
        ['components'],
        'Components',
        {
          kind: 'INLINE_OPTIONS',
          options: SPELL_COMPONENT_OPTIONS
        },
        {
          description: 'What the caster needs to say, do or hold to cast it.',
          section: SPELL_SECTIONS.casting,
          order: 30
        }
      )
    )
    .set(
      'classIds',
      selectMulti(
        ['classIds'],
        'Classes',
        {
          kind: 'DATA',
          relationship: table('classes', {
            selectColumns: ['id', 'label']
          })
        },
        {
          description: 'Which classes can learn or prepare this spell.',
          section: SPELL_SECTIONS.relationships,
          order: 10
        }
      )
    )
    .set(
      'magicSchoolId',
      selectSingle(
        ['magicSchoolId'],
        'Magic School',
        {
          kind: 'DATA',
          relationship: table('magic_schools', {
            selectColumns: ['id', 'label', 'description']
          })
        },
        {
          description: 'Its school of magic, which some features and items react to.',
          section: SPELL_SECTIONS.casting,
          order: 10
        }
      )
    )
    .set(
      'castingTime',
      groupObject(['castingTime'], 'Casting Time', () => CASTING_TIME_NODE_MAP, {
        description: 'How long the caster spends casting before the spell happens.',
        presentation: 'inline',
        section: SPELL_SECTIONS.casting,
        order: 5,
        requiredIf: true
      })
    )
    .set(
      'effects',
      groupArray(['effects'], 'Effects', () => SPELL_EFFECT_NODE_MAP, {
        section: SPELL_SECTIONS.effects,
        order: 10,
        presentation: 'branch',
        authoring: ARRANGED_COLLECTION_AUTHORING
      })
    )
})
