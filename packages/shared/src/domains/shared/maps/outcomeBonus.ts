import type { CreatureAuthored, OutcomeBonusAuthored } from '#authored'
import {
  CREATURE_BONUS_KINDS,
  OUTCOME_BONUS_PLACES,
  OUTCOME_BONUS_REGISTRY,
  outcomeBonusMapId,
  type OutcomeBonusKind,
  type OutcomeBonusPlace
} from '#core'
import { buildNodeMap, type NodeMap, SYSTEM_FIELD_AUTHORING } from '#utils'

const CODE_COLUMNS = ['id', 'label', 'description'] as const

/** The places whose reader also knows the spellcasting ability of the effect's source. */
const SPELLCASTING_PLACES: readonly OutcomeBonusPlace[] = ['DAMAGE', 'HEALING']

function createOutcomeBonusNodeMap(place: OutcomeBonusPlace): NodeMap<OutcomeBonusAuthored> {
  const kinds: readonly OutcomeBonusKind[] = OUTCOME_BONUS_PLACES[place]
  return buildNodeMap<OutcomeBonusAuthored>().define(
    outcomeBonusMapId(place),
    ({ map, nodes, cond, data, logic }) => {
      const { selectSingle, number, text } = nodes
      const { table } = data
      // Of the authored documents only a Creature has ability scores of its own.
      const inCreature = cond.root<CreatureAuthored>().holds(['abilityScores'])
      const optionsOf = (offered: readonly OutcomeBonusKind[]) =>
        offered.map((kind) => OUTCOME_BONUS_REGISTRY[kind])
      const isKind = (kind: OutcomeBonusKind) => cond.local().field(['bonusKind']).eq(kind)

      map.set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING)).set(
        'bonusKind',
        selectSingle(
          ['bonusKind'],
          'Bonus Kind',
          {
            kind: 'INLINE_GROUPS',
            optionGroups: [
              { showIf: logic.not(inCreature), options: optionsOf(kinds) },
              {
                showIf: inCreature,
                options: optionsOf(kinds.filter((kind) => CREATURE_BONUS_KINDS.includes(kind)))
              }
            ]
          },
          { requiredIf: true }
        )
      )
      if (kinds.includes('ABILITY_BONUS')) {
        const abilityOf = (
          source: 'abilities' | 'ability_modifier_references',
          showIf = isKind('ABILITY_BONUS')
        ) =>
          selectSingle(
            ['ability'],
            'Ability',
            { kind: 'DATA', relationship: table(source, { selectColumns: CODE_COLUMNS }) },
            { requiredIf: true, showIf, hiddenBehavior: 'CLEAR' }
          )
        if (SPELLCASTING_PLACES.includes(place))
          // A Creature supplies no spellcasting ability, so its form offers the abilities alone.
          map
            .set(
              'ability',
              abilityOf(
                'ability_modifier_references',
                logic.and([isKind('ABILITY_BONUS'), logic.not(inCreature)])
              )
            )
            .set(
              'creatureAbility',
              abilityOf('abilities', logic.and([isKind('ABILITY_BONUS'), inCreature]))
            )
        else map.set('ability', abilityOf('abilities'))
      }
      if (kinds.includes('SKILL_BONUS'))
        map.set(
          'skillId',
          selectSingle(
            ['skillId'],
            'Skill',
            { kind: 'DATA', relationship: table('skills', { selectColumns: CODE_COLUMNS }) },
            { requiredIf: true, showIf: isKind('SKILL_BONUS'), hiddenBehavior: 'CLEAR' }
          )
        )
      if (kinds.includes('CLASS_LEVEL'))
        map.set(
          'classId',
          selectSingle(
            ['classId'],
            'Class',
            { kind: 'DATA', relationship: table('classes', { selectColumns: ['id', 'label'] }) },
            { requiredIf: true, showIf: isKind('CLASS_LEVEL'), hiddenBehavior: 'CLEAR' }
          )
        )
      map
        .set('min', number(['min'], 'Minimum', { constraints: { minimum: 0 } }))
        .set('max', number(['max'], 'Maximum', { constraints: { minimum: 0 } }))
        .set('multiplier', number(['multiplier'], 'Multiplier', { constraints: { minimum: 0 } }))
        .set('order', number(['order'], 'Order', { ...SYSTEM_FIELD_AUTHORING, requiredIf: true }))
    }
  )
}

/** The authoring map of a bonus row in each place: it offers what `OUTCOME_BONUS_PLACES` says is read. */
export const OUTCOME_BONUS_NODE_MAPS = {
  DAMAGE: createOutcomeBonusNodeMap('DAMAGE') as NodeMap<OutcomeBonusAuthored<'DAMAGE'>>,
  HEALING: createOutcomeBonusNodeMap('HEALING') as NodeMap<OutcomeBonusAuthored<'HEALING'>>,
  DAMAGE_REDUCTION: createOutcomeBonusNodeMap('DAMAGE_REDUCTION') as NodeMap<
    OutcomeBonusAuthored<'DAMAGE_REDUCTION'>
  >,
  CHARGES: createOutcomeBonusNodeMap('CHARGES') as NodeMap<OutcomeBonusAuthored<'CHARGES'>>,
  SAVE_DC: createOutcomeBonusNodeMap('SAVE_DC') as NodeMap<OutcomeBonusAuthored<'SAVE_DC'>>
} as const satisfies { readonly [P in OutcomeBonusPlace]: NodeMap<OutcomeBonusAuthored<P>> }
