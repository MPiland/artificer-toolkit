import type { ConditionIfBuilder, DataBuilder, Logic, NormalizeForAccess } from '#utils'
import type { PredicateConditionAuthored } from '#authored'
import type { FacetExistMin } from './facetExists.js'

const CODE_COLUMNS = ['id', 'label', 'description'] as const

/**
 * The abilities an ability condition can name, shared by the list control and the single-code
 * control: a selection's own abilities where it narrows one, and every System ability otherwise.
 */
export function createFacetAbilitySource(
  { table, condition }: DataBuilder,
  { or }: Logic,
  cond: ConditionIfBuilder<NormalizeForAccess<PredicateConditionAuthored>>,
  owner: ReturnType<typeof cond.parent<FacetExistMin>>,
  selection: ReturnType<typeof cond.parent<FacetExistMin>>
) {
  const predicateCode = cond.local().field(['predicateCode'])

  return {
    kind: 'DATA',
    relationship: table('abilities', { selectColumns: CODE_COLUMNS }),
    filter: {
      kind: 'ALLOW',
      by: condition((c) =>
        c
          .if(predicateCode.eq('SPELLCASTING_ABILITY'))
          .then((o) =>
            o.condition((c2) =>
              c2
                .if(owner.field(['subject']).eq('CLASS'))
                .then((o2) =>
                  o2.mapValues('class_spellcasting', {
                    whereColumn: 'class_id',
                    valueColumn: 'ability_code',
                    input: selection.id(['classIds'])
                  })
                )
                .elseIf(
                  or([
                    owner.field(['subject']).eq('SUBCLASS'),
                    owner.field(['relationCode']).eq('SUBCLASS')
                  ])
                )
                .then((o2) =>
                  o2.mapValues('class_spellcasting', {
                    whereColumn: 'class_id',
                    valueColumn: 'ability_code',
                    input: selection.id(['subclassIds'])
                  })
                )
                .end()
            )
          )
          .elseIf(predicateCode.eq('SAVE_ABILITY_PROFICIENCY'))
          .then((o) =>
            o.condition((c2) =>
              c2
                .if(owner.field(['subject']).eq('CLASS'))
                .then((o2) =>
                  o2.chain((s) =>
                    s
                      .input('class_proficiency_grants', {
                        whereColumn: 'class_id',
                        valueColumn: 'proficiency_grant_id',
                        input: selection.id(['classIds'])
                      })
                      .mapValues('proficiency_grant_save_abilities', {
                        whereColumn: 'proficiency_grant_id',
                        valueColumn: 'ability_code'
                      })
                      .end()
                  )
                )
                .elseIf(
                  or([
                    owner.field(['subject']).eq('SUBCLASS'),
                    owner.field(['relationCode']).eq('SUBCLASS')
                  ])
                )
                .then((o2) =>
                  o2.chain((s) =>
                    s
                      .input('class_proficiency_grants', {
                        whereColumn: 'class_id',
                        valueColumn: 'proficiency_grant_id',
                        input: selection.id(['subclassIds'])
                      })
                      .mapValues('proficiency_grant_save_abilities', {
                        whereColumn: 'proficiency_grant_id',
                        valueColumn: 'ability_code'
                      })
                      .end()
                  )
                )
                .elseIf(owner.field(['subject']).eq('FEAT'))
                .then((o2) =>
                  o2.chain((s) =>
                    s
                      .input('feat_proficiency_grants', {
                        whereColumn: 'feat_id',
                        valueColumn: 'proficiency_grant_id',
                        input: selection.id(['featIds'])
                      })
                      .mapValues('proficiency_grant_save_abilities', {
                        whereColumn: 'proficiency_grant_id',
                        valueColumn: 'ability_code'
                      })
                      .end()
                  )
                )
                .elseIf(
                  or([
                    owner.field(['subject']).eq('FEATURE'),
                    owner.field(['relationCode']).eq('FEATURE')
                  ])
                )
                .then((o2) =>
                  o2.chain((s) =>
                    s
                      .input('feature_proficiency_grants', {
                        whereColumn: 'feature_id',
                        valueColumn: 'proficiency_grant_id',
                        input: selection.id(['featureIds'])
                      })
                      .mapValues('proficiency_grant_save_abilities', {
                        whereColumn: 'proficiency_grant_id',
                        valueColumn: 'ability_code'
                      })
                      .end()
                  )
                )
                .elseIf(
                  or([
                    owner.field(['subject']).eq('OPTION'),
                    owner.field(['relationCode']).eq('OPTION')
                  ])
                )
                .then((o2) =>
                  o2.chain((s) =>
                    s
                      .input('option_proficiency_grants', {
                        whereColumn: 'option_id',
                        valueColumn: 'proficiency_grant_id',
                        input: selection.id(['optionIds'])
                      })
                      .mapValues('proficiency_grant_save_abilities', {
                        whereColumn: 'proficiency_grant_id',
                        valueColumn: 'ability_code'
                      })
                      .end()
                  )
                )
                .elseIf(owner.field(['subject']).eq('CHARACTER'))
                .then((o2) => o2.chain((s) => s.seed('abilities', { valueColumn: 'id' }).end()))
                .end()
            )
          )
          .else((o) => o.chain((s) => s.seed('abilities', { valueColumn: 'id' }).end()))
          .end()
      )
    }
  } as const
}
