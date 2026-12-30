import type { EffectKind } from '#core'
import type { AuthoringPartMeta } from '#utils'

/** How the visual builder draws the parts of an effect's results. */
export const OUTCOME_PART: AuthoringPartMeta = {
  display: 'node',
  kindPath: ['effectKind'],
  nameFields: ['conditionId'],
  details: {
    scalingKind: ['levels', 'breakpoints', 'scalingSource', 'classId', 'min', 'max']
  }
}
/** Outcomes that leave something behind, which a result's duration or ending can take away. */
const LASTING_EFFECT_KINDS: readonly EffectKind[] = [
  'ACTION_ECONOMY_RULE',
  'ACTOR_RELATIONSHIP',
  'APPLY_GRANT',
  'CONCEAL_FROM_OBSERVERS',
  'CONDITION',
  'DETECT_CONCEALED',
  'HIT_POINT_MAXIMUM_REDUCTION',
  'MANIFEST',
  'MANUAL_ADJUDICATION',
  'MOVEMENT_RULE',
  'PLANT_PORTAL',
  'REMOVE_FROM_PLAY',
  'SCALAR_REDUCTION',
  'SOURCE_IMMUNITY',
  'TELEPATHIC_LINK'
]
/** Order only matters between outcomes, so a lone outcome is not asked how it resolves. */
const RESULT_KIND_ALONE = { select: 'resultKind', rows: 'outcomes', value: 'SINGLE' } as const
export const PATH_PART: AuthoringPartMeta = {
  display: 'row',
  applies: { list: 'results' },
  kindPath: ['pathCode'],
  quietFields: ['groupType', 'originKind'],
  usualValues: { selectionKind: 'FIXED' }
}
export const RESULT_BLOCK_PART: AuthoringPartMeta = {
  display: 'merged',
  quietFields: ['resultKind'],
  soleChoice: RESULT_KIND_ALONE,
  applies: {
    list: 'outcomes',
    lasting: {
      select: 'effectKind',
      values: LASTING_EFFECT_KINDS,
      settings: ['duration', 'lifecycle'],
      repeatsWith: 'lifecycle.recurringKind'
    }
  },
  listLabel: 'Effects'
}
export const RESULT_BRANCH_PART: AuthoringPartMeta = {
  display: 'node',
  quietFields: ['resultKind'],
  soleChoice: RESULT_KIND_ALONE
}
