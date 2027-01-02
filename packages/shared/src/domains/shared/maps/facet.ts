import { buildNodeMap, type NodeMap } from '#utils'
import {
  FacetBodyAuthored,
  FacetBodyGroupAuthored,
  PredicateConditionAuthored,
  type FacetConditionAuthored,
  type FacetAuthored,
  type FacetGroupAuthored
} from '#authored'
import {
  ACTIVATION_OPTIONS,
  AUTHORING_CONSTRAINT_OPTIONS,
  AUTHORING_MODE_KIND_OPTIONS,
  DAMAGE_DEFENSE_BYPASS_OPTIONS,
  EQUIPMENT_CATEGORY_OPTIONS,
  EQUIPMENT_PROPERTY_OPTIONS,
  facetPlaceSubjects,
  facetPlaceMapIds,
  getPredicateOptionsForSubject,
  NODE_SUBJECT_OPTIONS,
  SCALING_AMOUNT_OPTIONS,
  SELECTABLE_PREDICATE_CODES,
  type FacetMapIds,
  type FacetPlace,
  type FacetPlaceSubject,
  type NodeSubjectCode
} from '#core'
import { EFFECT_ID_NODE_MAP } from './effectId.js'
import { LEVELLED_PROFICIENCY_CODES, NUMERIC_PREDICATE_CODES } from './facetAmounts.js'
import { createFacetConditionNodeMap } from './facetCondition.js'
import { createFacetExistsNodeMap, type FacetExistMin } from './facetExists.js'
import { createFacetContextNodeMap } from './facetContext.js'
import { MEASUREMENT_NODE_MAP } from './measurement.js'
import {
  LOGIC_CONDITION_AUTHORING,
  LOGIC_CONTEXT_AUTHORING,
  LOGIC_OPTION_AUTHORING
} from './facetLogicAuthoring.js'

const CODE_COLUMNS = ['id', 'label', 'description'] as const

const facetBodyGroupNode = buildNodeMap<FacetBodyGroupAuthored>()

const FACET_BODY_GROUP_NODE_MAP = facetBodyGroupNode.define('facetBodyGroup', ({ map, nodes }) => {
  const { groupArray } = nodes
  map.set(
    'conditions',
    groupArray(['conditions'], 'Requirements', () => FACET_BODY_CONDITION_NODE_MAP, {
      presentation: 'inline',
      ...LOGIC_CONDITION_AUTHORING
    })
  )
})

const facetBodyNode = buildNodeMap<FacetBodyAuthored>()

const FACET_BODY_NODE_MAP = facetBodyNode.define('facetBody', ({ map, nodes }) => {
  const { selectSingle, groupArray } = nodes

  map
    .set(
      'authoringModeKind',
      selectSingle(
        ['authoringModeKind'],
        'Authoring Mode',
        {
          kind: 'INLINE_OPTIONS',
          options: AUTHORING_MODE_KIND_OPTIONS
        },
        {
          order: 2
        }
      )
    )
    .set(
      'groups',
      groupArray(['groups'], 'Groups', () => FACET_BODY_GROUP_NODE_MAP, {
        presentation: 'inline',
        ...LOGIC_OPTION_AUTHORING
      })
    )
})

const FACET_EXISTS_NODE_MAP = createFacetExistsNodeMap(FACET_BODY_NODE_MAP)

const facetPredicateNode = buildNodeMap<PredicateConditionAuthored>()

/** Offers the predicates `place` reads, or every predicate of the owner's subject without a place. */
function createFacetPredicateNodeMap(
  mapId: string,
  ownerScope: 'PARENT' | 'BODY',
  place?: FacetPlace
): NodeMap<PredicateConditionAuthored> {
  return facetPredicateNode.define(mapId, ({ map, logic, cond, data, nodes }) => {
    const { and, or } = logic
    const local = cond.local()
    const predicateCode = local.field(['predicateCode'])
    const showAmount = or(NUMERIC_PREDICATE_CODES.map((code) => predicateCode.eq(code)))
    const owner =
      ownerScope === 'PARENT' ? cond.parent<FacetExistMin>() : cond.ancestor<FacetExistMin>(3)
    const selection =
      ownerScope === 'PARENT' ? cond.parent<FacetExistMin>() : cond.ancestor<FacetExistMin>(2)
    const p = { field: owner.field, id: selection.id, scope: selection.scope }

    const { selectSingle, selectMulti, number, toggle, groupArray, groupObject } = nodes
    const { mapValues, table, condition } = data
    const attackActivation = predicateCode.eq('ATTACK_ACTIVATION')
    const attackRollMode = predicateCode.eq('ATTACK_ROLL_MODE')

    const predicateOptions = (
      place ? facetPlaceSubjects(place) : NODE_SUBJECT_OPTIONS.map(({ code }) => code)
    ).map((subject) => ({
      showIf: p.field([ownerScope === 'PARENT' ? 'subject' : 'relationCode']).eq(subject),
      options: getPredicateOptionsForSubject(subject, place)
    }))

    const showAuthoringMode = or(SELECTABLE_PREDICATE_CODES.map((c) => predicateCode.eq(c)))

    map
      .set(
        'constraint',
        selectSingle(
          ['constraint'],
          'Constraint',
          {
            kind: 'INLINE_OPTIONS',
            options: AUTHORING_CONSTRAINT_OPTIONS
          },
          { order: 1, requiredIf: true }
        )
      )
      .set(
        'predicateCode',
        selectSingle(
          ['predicateCode'],
          'Property',
          {
            kind: 'INLINE_GROUPS',
            optionGroups: predicateOptions
          },
          { order: 1, requiredIf: true }
        )
      )
      .set(
        'authoringModeKind',
        selectSingle(
          ['authoringModeKind'],
          'Authoring Mode',
          {
            kind: 'INLINE_OPTIONS',
            options: AUTHORING_MODE_KIND_OPTIONS
          },
          { order: 2, showIf: showAuthoringMode }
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
            order: 3,
            requiredIf: predicateCode.eq('CLASS_LEVEL'),
            showIf: predicateCode.eq('CLASS_LEVEL')
          }
        )
      )
      .set(
        'specializationIds',
        selectMulti(
          ['specializationIds'],
          'Subclass Specializations',
          {
            kind: 'DATA',
            relationship: mapValues('class_specializations', {
              whereColumn: 'class_id',
              valueColumn: 'id',
              selectColumns: ['id', 'label'],
              input: p.id(['subclassIds'])
            })
          },
          {
            order: 3,
            showIf: and([
              predicateCode.eq('SUBCLASS_SPECIALIZATION'),
              local.field(['authoringModeKind']).eq('SELECTED')
            ])
          }
        )
      )
      .set(
        'sizes',
        selectMulti(
          ['sizes'],
          'Sizes',
          {
            kind: 'DATA',
            relationship: data.table('sizes', { selectColumns: CODE_COLUMNS })
          },
          {
            order: 3,
            requiredIf: true,
            showIf: and([
              or([predicateCode.eq('SIZE'), predicateCode.eq('CREATURE_SIZE')]),
              local.field(['authoringModeKind']).eq('SELECTED')
            ])
          }
        )
      )
      .set(
        'creatureTypeIds',
        selectMulti(
          ['creatureTypeIds'],
          'Creature Types',
          {
            kind: 'DATA',
            relationship: table('creature_types', { selectColumns: CODE_COLUMNS })
          },
          {
            order: 3,
            requiredIf: true,
            showIf: and([
              or([predicateCode.eq('CREATURE_TYPE'), predicateCode.eq('SOURCE_CREATURE_TYPE')]),
              local.field(['authoringModeKind']).eq('SELECTED')
            ])
          }
        )
      )
      .set(
        'conditionIds',
        selectMulti(
          ['conditionIds'],
          'Conditions',
          {
            kind: 'DATA',
            relationship: table('condition_types', { selectColumns: CODE_COLUMNS })
          },
          {
            order: 3,
            requiredIf: true,
            showIf: and([
              predicateCode.eq('CREATURE_CONDITION'),
              local.field(['authoringModeKind']).eq('SELECTED')
            ])
          }
        )
      )
      .set(
        'traits',
        selectMulti(
          ['traits'],
          'Attack Traits',
          { kind: 'INLINE_OPTIONS', options: DAMAGE_DEFENSE_BYPASS_OPTIONS },
          {
            order: 3,
            requiredIf: true,
            showIf: and([
              predicateCode.eq('SOURCE_TRAIT'),
              local.field(['authoringModeKind']).eq('SELECTED')
            ])
          }
        )
      )
      .set(
        'min',
        number(['min'], 'Minimum', {
          order: 3,
          requiredIf: true,
          showIf: showAmount
        })
      )
      .set(
        'max',
        number(['max'], 'Maximum', {
          showIf: showAmount
        })
      )
      .set(
        'turnMovementDistance',
        groupObject(['distance'], 'Maximum Distance Moved', () => MEASUREMENT_NODE_MAP, {
          presentation: 'inline',
          order: 3,
          showIf: predicateCode.eq('TURN_MOVEMENT')
        })
      )
      .set(
        'maxSpeedFraction',
        number(['maxSpeedFraction'], 'Maximum Fraction of Speed', {
          order: 3,
          showIf: predicateCode.eq('TURN_MOVEMENT')
        })
      )
      .set(
        'effectIds',
        groupArray(['effectIds'], 'Active Effects', () => EFFECT_ID_NODE_MAP, {
          order: 3,
          presentation: 'inline',
          showIf: or([
            predicateCode.eq('HOLDER_ACTIVE_EFFECT'),
            predicateCode.eq('BOUND_BY_EFFECT')
          ])
        })
      )
      .set(
        'featureIds',
        selectMulti(
          ['featureIds'],
          'Features',
          {
            kind: 'DATA',
            relationship: table('features', {
              selectColumns: ['id', 'label']
            })
          },
          {
            order: 3,
            requiredIf: and([
              predicateCode.eq('FEATURE_OBTAINED'),
              p.field(['subject']).eq('CHARACTER')
            ]),
            showIf: and([
              p.field(['subject']).eq('CHARACTER'),
              or([predicateCode.eq('FEATURE_OBTAINED'), predicateCode.eq('OPTION_OBTAINED')])
            ])
          }
        )
      )
      .set(
        'optionIds',
        selectMulti(
          ['optionIds'],
          'Options',
          {
            kind: 'DATA',
            preserveUnknownOptions: true,
            relationship: condition((c) =>
              c
                .if(local.scope(['featureIds']).allOrMissing)
                .then((o) =>
                  o.table('options', {
                    selectColumns: ['id', 'label']
                  })
                )
                .else((o) =>
                  o.chain((s) =>
                    s
                      .input('feature_options', {
                        whereColumn: 'feature_id',
                        valueColumn: 'option_id',
                        input: local.id(['featureIds'])
                      })
                      .mapValues('options', {
                        whereColumn: 'id',
                        valueColumn: 'id',
                        selectColumns: ['id', 'label']
                      })
                      .end()
                  )
                )
                .end()
            )
          },
          {
            order: 3,
            requiredIf: true,
            showIf: and([predicateCode.eq('OPTION_OBTAINED'), p.field(['subject']).eq('CHARACTER')])
          }
        )
      )
      .set(
        'magicSchoolIds',
        selectMulti(
          ['magicSchoolIds'],
          'Magic Schools',
          {
            kind: 'DATA',
            // Any spell can be of any school; selected spells offer only their own schools.
            relationship: condition((c) =>
              c
                .if(p.scope(['spellIds']).all)
                .then((o) => o.table('magic_schools', { selectColumns: CODE_COLUMNS }))
                .else((o) =>
                  o.chain((s) =>
                    s
                      .input('spells', {
                        whereColumn: 'id',
                        valueColumn: 'magic_school_id',
                        input: p.id(['spellIds'])
                      })
                      .mapValues('magic_schools', {
                        whereColumn: 'id',
                        valueColumn: 'id',
                        selectColumns: CODE_COLUMNS
                      })
                      .end()
                  )
                )
                .end()
            )
          },
          {
            order: 3,
            showIf: and([
              predicateCode.eq('MAGIC_SCHOOL'),
              local.field(['authoringModeKind']).eq('SELECTED')
            ])
          }
        )
      )
      .set(
        'singleAbility',
        selectSingle(
          ['abilities'],
          'Ability',
          { kind: 'DATA', relationship: table('abilities', { selectColumns: CODE_COLUMNS }) },
          {
            order: 3,
            requiredIf: true,
            showIf: or([
              predicateCode.eq('ABILITY_SCORE'),
              and([
                predicateCode.eq('SAVE_ABILITY_PROFICIENCY'),
                local.field(['authoringModeKind']).eq('SELECTED')
              ])
            ])
          }
        )
      )
      .set(
        'ability',
        selectSingle(
          ['ability'],
          'Attack Ability',
          { kind: 'DATA', relationship: data.table('abilities', { selectColumns: CODE_COLUMNS }) },
          {
            order: 3,
            showIf: predicateCode.eq('ATTACK_ABILITY'),
            requiredIf: predicateCode.eq('ATTACK_ABILITY')
          }
        )
      )
      .set(
        'activation',
        selectSingle(
          ['activation'],
          'Attack Activation',
          { kind: 'INLINE_OPTIONS', options: ACTIVATION_OPTIONS },
          { order: 3, showIf: attackActivation, requiredIf: attackActivation }
        )
      )
      .set(
        'rollMode',
        selectSingle(
          ['rollMode'],
          'Advantage or Disadvantage',
          {
            kind: 'DATA',
            relationship: table('roll_modes', { selectColumns: CODE_COLUMNS })
          },
          { order: 3, showIf: attackRollMode, requiredIf: attackRollMode }
        )
      )
      .set(
        'negated',
        toggle(['negated'], 'Any other roll mode', { order: 3, showIf: attackRollMode })
      )
      .set(
        'enemyDistance',
        groupObject(['distance'], 'Within', () => MEASUREMENT_NODE_MAP, {
          presentation: 'inline',
          order: 3,
          showIf: predicateCode.eq('ENEMY_NEAR_TARGET'),
          requiredIf: predicateCode.eq('ENEMY_NEAR_TARGET')
        })
      )
      .set(
        'closedDistance',
        groupObject(['distance'], 'Minimum Distance Closed', () => MEASUREMENT_NODE_MAP, {
          presentation: 'inline',
          order: 3,
          showIf: predicateCode.eq('MOVED_TOWARD_TARGET'),
          requiredIf: predicateCode.eq('MOVED_TOWARD_TARGET')
        })
      )
      .set(
        'damageOver',
        number(['over'], 'Damage Over', {
          order: 3,
          showIf: predicateCode.eq('CONCENTRATION_DAMAGE_OVER'),
          requiredIf: predicateCode.eq('CONCENTRATION_DAMAGE_OVER')
        })
      )
      .set(
        'perSpellLevel',
        number(['perSpellLevel'], 'Plus Per Spell Level', {
          order: 4,
          showIf: predicateCode.eq('CONCENTRATION_DAMAGE_OVER'),
          requiredIf: predicateCode.eq('CONCENTRATION_DAMAGE_OVER')
        })
      )
      .set(
        'requiresDaylight',
        toggle(['requiresDaylight'], 'Daylight only', {
          order: 3,
          showIf: predicateCode.eq('HOLDER_IN_BRIGHT_LIGHT')
        })
      )
      .set(
        'category',
        selectSingle(
          ['category'],
          'Equipment Category',
          {
            kind: 'INLINE_OPTIONS',
            options: EQUIPMENT_CATEGORY_OPTIONS,
            filter: {
              kind: 'ALLOW',
              by: condition((c) =>
                c
                  .if(
                    and([
                      or([
                        predicateCode.eq('EQUIPMENT_CATEGORY'),
                        predicateCode.eq('EQUIPMENT_PROPERTY')
                      ]),
                      p.field(['subject']).eq('EQUIPMENT')
                    ])
                  )
                  .then((o) =>
                    o.condition((c2) =>
                      c2
                        .if(p.scope(['equipmentIds']).selected)
                        .then((o2) =>
                          o2.mapValues('equipment', {
                            whereColumn: 'id',
                            valueColumn: 'category',
                            input: p.id(['equipmentIds'])
                          })
                        )
                        .elseIf(p.scope(['equipmentIds']).all)
                        .then((o2) =>
                          o2.chain((s) => s.seed('equipment', { valueColumn: 'category' }).end())
                        )
                        .end()
                    )
                  )
                  .elseIf(predicateCode.eq('EQUIPMENT_EQUIPPED'))
                  .then((o) =>
                    o.condition((c2) =>
                      c2
                        .if(local.scope(['equipmentIds']).selected)
                        .then((o) =>
                          o.mapValues('equipment', {
                            whereColumn: 'id',
                            valueColumn: 'category',
                            input: local.id(['equipmentIds'])
                          })
                        )
                        .elseIf(local.scope(['equipmentIds']).all)
                        .then((o) =>
                          o.chain((s) => s.seed('equipment', { valueColumn: 'category' }).end())
                        )
                        .end()
                    )
                  )
                  .else((o) =>
                    o.chain((s) => s.seed('equipment', { valueColumn: 'category' }).end())
                  )
                  .end()
              )
            }
          },
          {
            order: 3,
            showIf: or([
              predicateCode.eq('EQUIPMENT_CATEGORY'),
              predicateCode.eq('EQUIPMENT_PROPERTY'),
              predicateCode.eq('EQUIPMENT_PROFICIENCY'),
              predicateCode.eq('EQUIPMENT_PROPERTY_PROFICIENCY'),
              predicateCode.eq('EQUIPMENT_EQUIPPED')
            ]),
            requiredIf: predicateCode.eq('EQUIPMENT_CATEGORY')
          }
        )
      )
      .set(
        'properties',
        selectMulti(
          ['properties'],
          'Equipment Properties',
          {
            kind: 'INLINE_OPTIONS',
            options: EQUIPMENT_PROPERTY_OPTIONS,
            filter: {
              kind: 'ALLOW',
              by: condition((c) =>
                c
                  .if(predicateCode.eq('EQUIPMENT_PROPERTY'))
                  .then((o) =>
                    o.condition((c2) =>
                      c2
                        .if(p.scope(['equipmentIds']).selected)
                        .then((o2) =>
                          o2.mapValues('equipment_properties', {
                            whereColumn: 'equipment_id',
                            valueColumn: 'property_code',
                            input: p.id(['equipmentIds'])
                          })
                        )
                        .elseIf(p.scope(['equipmentIds']).all)
                        .then((o2) =>
                          o2.chain((s) =>
                            s.seed('equipment_properties', { valueColumn: 'property_code' }).end()
                          )
                        )
                        .end()
                    )
                  )
                  .elseIf(predicateCode.eq('EQUIPMENT_EQUIPPED'))
                  .then((o) =>
                    o.condition((c2) =>
                      c2
                        .if(local.scope(['equipmentIds']).selected)
                        .then((o) =>
                          o.mapValues('equipment_properties', {
                            whereColumn: 'equipment_id',
                            valueColumn: 'property_code',
                            input: local.id(['equipmentIds'])
                          })
                        )
                        .elseIf(local.scope(['equipmentIds']).all)
                        .then((o) =>
                          o.chain((s) =>
                            s.seed('equipment_properties', { valueColumn: 'property_code' }).end()
                          )
                        )
                        .end()
                    )
                  )
                  .else((o) =>
                    o.chain((s) =>
                      s.seed('equipment_properties', { valueColumn: 'property_code' }).end()
                    )
                  )
                  .end()
              )
            }
          },
          {
            order: 3,
            requiredIf: and([
              or([
                predicateCode.eq('EQUIPMENT_PROPERTY'),
                predicateCode.eq('EQUIPMENT_PROPERTY_PROFICIENCY'),
                predicateCode.eq('ATTACK_ACTION_OTHER_WEAPON')
              ]),
              local.field(['authoringModeKind']).eq('SELECTED')
            ]),
            showIf: or([
              and([
                or([
                  predicateCode.eq('EQUIPMENT_PROPERTY'),
                  predicateCode.eq('EQUIPMENT_PROPERTY_PROFICIENCY'),
                  predicateCode.eq('ATTACK_ACTION_OTHER_WEAPON')
                ]),
                local.field(['authoringModeKind']).eq('SELECTED')
              ]),
              predicateCode.eq('EQUIPMENT_PROFICIENCY'),
              predicateCode.eq('EQUIPMENT_EQUIPPED')
            ])
          }
        )
      )
      .set(
        'equipmentIds',
        selectMulti(
          ['equipmentIds'],
          'Equipment',
          {
            kind: 'DATA',
            relationship: table('equipment', {
              selectColumns: ['id', 'label']
            })
          },
          {
            order: 3,
            showIf: and([
              or([
                predicateCode.eq('EQUIPMENT_PROFICIENCY'),
                predicateCode.eq('EQUIPMENT_EQUIPPED')
              ]),
              local.field(['authoringModeKind']).eq('SELECTED')
            ])
          }
        )
      )
      .set(
        'level',
        selectSingle(
          ['level'],
          'Proficiency Level',
          {
            kind: 'INLINE_OPTIONS',
            options: SCALING_AMOUNT_OPTIONS
          },
          {
            order: 3,
            requiredIf: true,
            showIf: or(LEVELLED_PROFICIENCY_CODES.map((code) => predicateCode.eq(code)))
          }
        )
      )
      .set(
        'languageIds',
        selectMulti(
          ['languageIds'],
          'Languages',
          {
            kind: 'DATA',
            relationship: table('languages', { selectColumns: CODE_COLUMNS })
          },
          {
            order: 3,
            showIf: and([
              predicateCode.eq('LANGUAGE_PROFICIENCY'),
              local.field(['authoringModeKind']).eq('SELECTED')
            ])
          }
        )
      )
      .set(
        'damageTypeIds',
        selectMulti(
          ['damageTypeIds'],
          'Damage Types',
          {
            kind: 'DATA',
            // Any spell or item can deal any type; selected ones offer only the types they deal.
            relationship: condition((c) =>
              c
                .if(or([p.scope(['spellIds']).all, p.scope(['equipmentIds']).all]))
                .then((o) => o.table('damage_types', { selectColumns: CODE_COLUMNS }))
                .else((o) =>
                  o.chain((s) =>
                    s
                      .condition((c) =>
                        c
                          .if(p.field(['subject']).eq('SPELL'))
                          .then((o) =>
                            o.mapValues('spell_effects', {
                              whereColumn: 'spell_id',
                              valueColumn: 'effect_id',
                              input: p.id(['spellIds'])
                            })
                          )
                          .elseIf(p.field(['subject']).eq('EQUIPMENT'))
                          .then((o) =>
                            o.mapValues('equipment_effects', {
                              whereColumn: 'equipment_id',
                              valueColumn: 'effect_id',
                              input: p.id(['equipmentIds'])
                            })
                          )
                          .end()
                      )
                      .mapValues('effect_paths', {
                        whereColumn: 'effect_id',
                        valueColumn: 'id'
                      })
                      .mapValues('effect_path_result_blocks', {
                        whereColumn: 'path_id',
                        valueColumn: 'result_block_id'
                      })
                      .mapValues('effect_result_block_outcomes', {
                        whereColumn: 'result_block_id',
                        valueColumn: 'outcome_id'
                      })
                      .mapValues('damages', {
                        whereColumn: 'id',
                        valueColumn: 'damage_type_id'
                      })
                      .end()
                  )
                )
                .end()
            )
          },
          {
            order: 3,
            requiredIf: true,
            showIf: and([
              predicateCode.eq('DAMAGE_TYPE'),
              local.field(['authoringModeKind']).eq('SELECTED')
            ])
          }
        )
      )
      .set(
        'spellIds',
        selectMulti(
          ['spellIds'],
          'Spells',
          {
            kind: 'DATA',
            relationship: table('spells', {
              selectColumns: ['id', 'label']
            })
          },
          {
            order: 3,
            requiredIf: true,
            showIf: and([predicateCode.eq('SPELL_OBTAINED'), p.field(['subject']).eq('CHARACTER')])
          }
        )
      )
      .set(
        'featIds',
        selectMulti(
          ['featIds'],
          'Feats',
          {
            kind: 'DATA',
            relationship: table('feats', {
              selectColumns: ['id', 'label']
            })
          },
          {
            order: 3,
            requiredIf: true,
            showIf: and([predicateCode.eq('FEAT_OBTAINED'), p.field(['subject']).eq('CHARACTER')])
          }
        )
      )
      .set(
        'heritageIds',
        selectMulti(
          ['heritageIds'],
          'Heritages',
          {
            kind: 'DATA',
            relationship: table('heritages', { selectColumns: CODE_COLUMNS })
          },
          {
            order: 3,
            requiredIf: true,
            showIf: and([
              predicateCode.eq('HERITAGE'),
              local.field(['authoringModeKind']).eq('SELECTED'),
              p.field(['subject']).eq('CHARACTER')
            ])
          }
        )
      )
      .set(
        'skillIds',
        selectMulti(
          ['skillIds'],
          'Skills',
          {
            kind: 'DATA',
            relationship: table('skills', { selectColumns: CODE_COLUMNS })
          },
          {
            order: 3,
            requiredIf: true,
            showIf: and([
              predicateCode.eq('SKILL_PROFICIENCY'),
              local.field(['authoringModeKind']).eq('SELECTED')
            ])
          }
        )
      )
  })
}

/** The maps of one facet: its groups, the contexts they hold and the conditions of each. */
function createFacetNodeMap<S extends NodeSubjectCode>(
  mapIds: FacetMapIds,
  subjects: readonly S[],
  conditionNodeMap: NodeMap<FacetConditionAuthored>,
  place?: FacetPlace
): NodeMap<FacetAuthored<S>> {
  const contextNodeMap = createFacetContextNodeMap(
    mapIds.context,
    subjects,
    conditionNodeMap,
    place
  )
  const groupNodeMap = buildNodeMap<FacetGroupAuthored<S>>().define(
    mapIds.group,
    ({ map, nodes }) => {
      map.set(
        'contexts',
        nodes.groupArray(['contexts'], 'Context', () => contextNodeMap, {
          presentation: 'inline',
          ...LOGIC_CONTEXT_AUTHORING
        })
      )
    }
  )
  return buildNodeMap<FacetAuthored<S>>().define(mapIds.facet, ({ map, nodes }) => {
    map.set(
      'groups',
      nodes.groupArray(['groups'], 'Groups', () => groupNodeMap, {
        presentation: 'inline',
        ...LOGIC_OPTION_AUTHORING
      })
    )
  })
}

function createPlaceFacetNodeMap<P extends FacetPlace>(
  place: P
): NodeMap<FacetAuthored<FacetPlaceSubject<P>>> {
  const mapIds = facetPlaceMapIds(place)
  return createFacetNodeMap<FacetPlaceSubject<P>>(
    mapIds,
    facetPlaceSubjects(place),
    createFacetConditionNodeMap(
      mapIds.condition,
      createFacetPredicateNodeMap(`${mapIds.condition}.predicate`, 'PARENT', place)
    ),
    place
  )
}

/** The authoring map of each place a facet is read: it offers what `FACET_PLACES` says is read there. */
export const FACET_PLACE_NODE_MAPS = {
  MODIFIER_GRANT: createPlaceFacetNodeMap('MODIFIER_GRANT'),
  SPELL_GRANT: createPlaceFacetNodeMap('SPELL_GRANT'),
  SPELL_FILTER: createPlaceFacetNodeMap('SPELL_FILTER'),
  FEATURE: createPlaceFacetNodeMap('FEATURE'),
  FEATURE_OPTION: createPlaceFacetNodeMap('FEATURE_OPTION'),
  ITEM: createPlaceFacetNodeMap('ITEM'),
  ITEM_EFFECT: createPlaceFacetNodeMap('ITEM_EFFECT'),
  STARTING_EQUIPMENT: createPlaceFacetNodeMap('STARTING_EQUIPMENT'),
  USE_PATH: createPlaceFacetNodeMap('USE_PATH'),
  ATTACK_PATH: createPlaceFacetNodeMap('ATTACK_PATH'),
  SAVE_PATH: createPlaceFacetNodeMap('SAVE_PATH')
} as const satisfies {
  // A basic action is seeded, never authored in a form.
  readonly [P in Exclude<FacetPlace, 'BASIC_ACTION'>]: NodeMap<FacetAuthored<FacetPlaceSubject<P>>>
}

const FACET_BODY_CONDITION_NODE_MAP = createFacetConditionNodeMap(
  'facetBodyCondition',
  createFacetPredicateNodeMap('facetBodyPredicate', 'BODY')
)

/** Feat prerequisites: every condition of a Character, and the one related-subject branch left. */
export const CHARACTER_FACET_NODE_MAP = createFacetNodeMap(
  {
    facet: 'characterFacet',
    group: 'characterFacetGroup',
    context: 'characterFacetContext',
    condition: 'characterFacetCondition'
  },
  ['CHARACTER'],
  createFacetConditionNodeMap(
    'characterFacetCondition',
    createFacetPredicateNodeMap('characterFacetPredicate', 'PARENT'),
    FACET_EXISTS_NODE_MAP
  )
)
