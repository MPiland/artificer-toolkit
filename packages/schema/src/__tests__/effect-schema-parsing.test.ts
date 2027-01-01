import { describe, expect, it } from 'vitest'

import { effectDtoSchema } from '../effects/effect.js'
import { createFollowUpSaveDtoSchema } from '../effects/followUpSave.js'
import { hitPointMaximumReductionDtoSchema } from '../effects/hitPointMaximumReduction.js'
import { manifestBehaviorPathDtoSchema, pathDtoSchema } from '../effects/path.js'
import { targetingDtoSchema } from '../effects/targeting.js'
import { spellAuthoredDtoSchema } from '../subjects/spell.js'
import { z } from '../zod.js'

type ParsedEffectForAssertions = {
  invocation: {
    kind?: string
    triggerCode?: string
    savingThrow?: unknown
  }
  paths: Array<{
    pathCode?: string
    results?: Array<
      Record<string, unknown> & {
        outcomes?: Array<
          Record<string, unknown> & {
            bonuses?: Array<Record<string, unknown>>
          }
        >
        lifecycle?: Record<string, unknown>
      }
    >
  }>
}

function singleResultBlock(
  id: string,
  outcome: Record<string, unknown>,
  extra: Record<string, unknown> = {}
) {
  return {
    id,
    order: 1,
    resultKind: 'SINGLE',
    outcomes: [outcome],
    ...extra
  }
}

function sequenceResultBlock(
  id: string,
  outcomes: Record<string, unknown>[],
  extra: Record<string, unknown> = {}
) {
  return {
    id,
    order: 1,
    resultKind: 'SEQUENCE',
    outcomes,
    ...extra
  }
}

function fixedPath(
  id: string,
  order: number,
  pathCode: string,
  resultBlock: Record<string, unknown>,
  extra: Record<string, unknown> = {}
) {
  return {
    id,
    order,
    pathCode,
    groupType: 'SINGLE',
    selectionKind: 'FIXED',
    results: [resultBlock],
    ...extra
  }
}

function choicePath(
  id: string,
  order: number,
  pathCode: string,
  options: Record<string, unknown>[],
  extra: Record<string, unknown> = {}
) {
  return {
    id,
    order,
    pathCode,
    groupType: 'CHOICE',
    selectionKind: 'CHOICE',
    results: options,
    ...extra
  }
}

function exactRollTablePath(
  id: string,
  order: number,
  pathCode: string,
  rows: Record<string, unknown>[],
  extra: Record<string, unknown> = {}
) {
  return {
    id,
    order,
    pathCode,
    groupType: 'SINGLE',
    selectionKind: 'ROLL_TABLE',
    rollTableKind: 'EXACT',
    dieConfig: '1d4',
    results: rows,
    ...extra
  }
}

describe('effect schema parsing', () => {
  it.each([
    ['path', pathDtoSchema],
    ['manifest behavior path', manifestBehaviorPathDtoSchema]
  ] as const)(
    'accepts manual outcomes and rejects closed rules through the %s schema',
    (_name, schema) => {
      const outcomes = [
        {
          id: 'manual-adjudication-outcome',
          effectKind: 'MANUAL_ADJUDICATION',
          label: 'Resolve manually',
          instructions: 'Resolve at the table.',
          reasonCode: 'NARRATIVE_JUDGMENT'
        }
      ]
      const malformedOutcomes: Record<string, unknown>[] = [
        // The retired closed-rule outcome (SPELLS-4.T4e): no rule kind makes it authorable again.
        { id: 'closed-rule-outcome', effectKind: 'CLOSED_RULE', ruleKind: 'ANY_RULE' },
        { id: 'closed-rule-outcome', effectKind: 'CLOSED_RULE' }
      ]
      for (const missingField of ['label', 'instructions', 'reasonCode'] as const) {
        const outcome: Record<string, unknown> = { ...outcomes[0] }
        delete outcome[missingField]
        malformedOutcomes.push(outcome)
      }

      for (const outcome of outcomes) {
        const parsed = schema.parse(
          fixedPath(
            `${outcome.id}-path`,
            1,
            'ON_USE',
            singleResultBlock(`${outcome.id}-result`, outcome)
          )
        )
        expect(parsed).toMatchObject({
          results: [{ order: 1, outcomes: [{ effectKind: outcome.effectKind }] }]
        })
      }
      for (const outcome of malformedOutcomes) {
        expect(
          schema.safeParse(
            fixedPath(
              'invalid-outcome-path',
              1,
              'ON_USE',
              singleResultBlock('invalid-outcome-result', outcome)
            )
          ).success
        ).toBe(false)
      }
    }
  )

  it.each([
    ['path', pathDtoSchema],
    ['manifest behavior path', manifestBehaviorPathDtoSchema]
  ] as const)(
    'accepts a payload-free ADD_SPEED_TO_MOVEMENT rule and an ENABLE opportunity-attack-immunity grant through the %s schema',
    (_name, schema) => {
      const outcomes = [
        { id: 'dash-outcome', effectKind: 'MOVEMENT_RULE', ruleKind: 'ADD_SPEED_TO_MOVEMENT' },
        {
          id: 'disengage-outcome',
          effectKind: 'APPLY_GRANT',
          grants: {
            modifiers: [
              {
                id: 'disengage-grant',
                grantKind: 'MODIFIER_GRANT',
                valueDomainCode: 'OPPORTUNITY_ATTACK_IMMUNITY',
                domain: {},
                modifierKind: 'ENABLE',
                scope: 'GLOBAL',
                selectionKind: 'GRANTED',
                order: 0
              }
            ]
          }
        }
      ]
      for (const outcome of outcomes)
        expect(
          schema.parse(
            fixedPath(
              `${outcome.id}-path`,
              1,
              'ON_USE',
              singleResultBlock(`${outcome.id}-result`, outcome)
            )
          )
        ).toMatchObject({
          results: [{ order: 1, outcomes: [{ effectKind: outcome.effectKind }] }]
        })
    }
  )

  it('accepts one UUID-backed maximum hit point reduction source and its recovery tags', () => {
    const valid = {
      id: '00000000-0000-4000-8000-0000000000f0',
      effectKind: 'HIT_POINT_MAXIMUM_REDUCTION',
      amountSource: {
        kind: 'DAMAGE_TAKEN',
        damageOutcomeId: '00000000-0000-4000-8000-0000000000f1'
      },
      recoveryTags: ['RESTORE_HIT_POINT_MAXIMUM']
    }
    expect(hitPointMaximumReductionDtoSchema.safeParse(valid).success).toBe(true)
    // Life Drain also ends on a long rest (D62).
    for (const recoveryTags of [
      ['RESTORE_HIT_POINT_MAXIMUM', 'LONG_REST'],
      ['LONG_REST', 'RESTORE_HIT_POINT_MAXIMUM']
    ])
      expect(hitPointMaximumReductionDtoSchema.safeParse({ ...valid, recoveryTags }).success).toBe(
        true
      )
    // Restoration magic always ends a reduction; tags are unique.
    for (const recoveryTags of [
      [],
      ['LONG_REST'],
      ['RESTORE_HIT_POINT_MAXIMUM', 'RESTORE_HIT_POINT_MAXIMUM'],
      ['RESTORE_HIT_POINT_MAXIMUM', 'SHORT_REST']
    ])
      expect(hitPointMaximumReductionDtoSchema.safeParse({ ...valid, recoveryTags }).success).toBe(
        false
      )
    expect(
      hitPointMaximumReductionDtoSchema.safeParse({
        ...valid,
        amountSource: { kind: 'DAMAGE_TAKEN', damageOutcomeId: 'damage-1' }
      }).success
    ).toBe(false)
  })

  it('rejects a cylinder shape without its authored height', () => {
    expect(
      effectDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000000e0',
        order: 1,
        invocation: {
          triggerCode: 'ACTIVATED',
          activation: { code: 'ACTION', amount: 1 },
          range: {
            id: 'cylinder-range',
            rangeKind: 'DISTANCE',
            amount: 30,
            unit: 'FEET'
          },
          shape: {
            id: 'cylinder-shape',
            shapeKind: 'CYLINDER',
            radius: { amount: 10, unit: 'FEET' }
          }
        },
        paths: [
          fixedPath(
            'cylinder-path',
            1,
            'ON_USE',
            singleResultBlock('cylinder-result', {
              id: 'cylinder-outcome',
              effectKind: 'CONDITION',
              conditionId: 'cylinder-condition'
            })
          )
        ]
      }).success
    ).toBe(false)
  })

  it('accepts action resource use and rejects passive, zero-cost, and partial resource use', () => {
    const actionEffect = {
      id: '00000000-0000-4000-8000-0000000000e1',
      order: 1,
      invocation: {
        kind: 'ACTION',
        triggerCode: 'ACTIVATED',
        activation: { code: 'ACTION', amount: 1 },
        range: { id: 'resource-use-range', rangeKind: 'SELF' },
        resourceUse: { chargeId: 'resource-use-charge', cost: 2 }
      },
      paths: [
        fixedPath(
          'resource-use-path',
          1,
          'ON_USE',
          singleResultBlock('resource-use-result', {
            id: 'resource-use-outcome',
            effectKind: 'CONDITION',
            conditionId: 'resource-use-condition'
          })
        )
      ]
    }

    expect(effectDtoSchema.safeParse(actionEffect).success).toBe(true)
    expect(
      effectDtoSchema.safeParse({
        ...actionEffect,
        invocation: { ...actionEffect.invocation, kind: 'PASSIVE' }
      }).success
    ).toBe(false)
    expect(
      effectDtoSchema.safeParse({
        ...actionEffect,
        invocation: {
          ...actionEffect.invocation,
          resourceUse: { chargeId: 'resource-use-charge', cost: 0 }
        }
      }).success
    ).toBe(false)
    expect(
      effectDtoSchema.safeParse({
        ...actionEffect,
        invocation: {
          ...actionEffect.invocation,
          resourceUse: { chargeId: 'resource-use-charge' }
        }
      }).success
    ).toBe(false)
  })

  it('accepts an ATTACKED_SELF reaction trigger only on a REACTION action', () => {
    const attackedSelf = {
      id: '00000000-0000-4000-8000-0000000000ea',
      order: 1,
      invocation: {
        kind: 'ACTION',
        triggerCode: 'ACTIVATED',
        activation: { code: 'REACTION', amount: 1 },
        range: { id: 'attacked-self-range', rangeKind: 'SELF' },
        reactionTrigger: { kind: 'ATTACKED_SELF' }
      },
      paths: [
        fixedPath(
          'attacked-self-path',
          1,
          'ON_USE',
          singleResultBlock('attacked-self-result', {
            id: 'attacked-self-outcome',
            effectKind: 'CONDITION',
            conditionId: 'attacked-self-condition'
          })
        )
      ]
    }

    expect(effectDtoSchema.parse(attackedSelf).invocation).toMatchObject({
      reactionTrigger: { kind: 'ATTACKED_SELF' }
    })
    expect(
      effectDtoSchema.safeParse({
        ...attackedSelf,
        invocation: {
          ...attackedSelf.invocation,
          activation: { code: 'ACTION', amount: 1 }
        }
      }).success
    ).toBe(false)
    expect(
      effectDtoSchema.safeParse({
        ...attackedSelf,
        invocation: { ...attackedSelf.invocation, reactionTrigger: { kind: 'UNKNOWN' } }
      }).success
    ).toBe(false)
  })

  it('accepts a SPELL_CAST reaction that cancels the triggering event, only on a REACTION action', () => {
    const spellCast = {
      id: '00000000-0000-4000-8000-0000000000ec',
      order: 1,
      invocation: {
        kind: 'ACTION',
        triggerCode: 'ACTIVATED',
        activation: { code: 'REACTION', amount: 1 },
        range: { id: 'spell-cast-range', rangeKind: 'DISTANCE', amount: 60, unit: 'FEET' },
        reactionTrigger: { kind: 'SPELL_CAST' }
      },
      paths: [
        fixedPath(
          'spell-cast-path',
          1,
          'ON_USE',
          singleResultBlock('spell-cast-result', {
            id: 'spell-cast-outcome',
            effectKind: 'CANCEL_TRIGGERING_EVENT'
          })
        )
      ]
    }

    expect(effectDtoSchema.parse(spellCast).invocation).toMatchObject({
      reactionTrigger: { kind: 'SPELL_CAST' }
    })
    expect(
      effectDtoSchema.safeParse({
        ...spellCast,
        invocation: { ...spellCast.invocation, activation: { code: 'ACTION', amount: 1 } }
      }).success
    ).toBe(false)
    expect(
      effectDtoSchema.safeParse({
        ...spellCast,
        invocation: { ...spellCast.invocation, reactionTrigger: { kind: 'SPELL_CAST', stage: 'X' } }
      }).success
    ).toBe(false)
  })

  it('accepts a SPELL_CAST reaction that gates a higher-level cast behind an ability check', () => {
    const withCheck = (higherLevelCheck: unknown) =>
      effectDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000000ed',
        order: 1,
        invocation: {
          kind: 'ACTION',
          triggerCode: 'ACTIVATED',
          activation: { code: 'REACTION', amount: 1 },
          range: { id: 'gate-range', rangeKind: 'DISTANCE', amount: 60, unit: 'FEET' },
          reactionTrigger: { kind: 'SPELL_CAST', higherLevelCheck }
        },
        paths: [
          fixedPath(
            'gate-path',
            1,
            'ON_USE',
            singleResultBlock('gate-result', {
              id: 'gate-outcome',
              effectKind: 'CANCEL_TRIGGERING_EVENT'
            })
          )
        ]
      })

    expect(withCheck({ ability: 'SPELLCASTING', baseDc: 10 }).success).toBe(true)
    expect(withCheck({ ability: 'WISDOM', baseDc: 0 }).success).toBe(true)
    expect(withCheck({ ability: 'none', baseDc: 10 }).success).toBe(false)
    expect(withCheck({ ability: 'SPELLCASTING', baseDc: -1 }).success).toBe(false)
    expect(withCheck({ ability: 'SPELLCASTING', baseDc: 10.5 }).success).toBe(false)
    expect(withCheck({ ability: 'SPELLCASTING' }).success).toBe(false)
  })

  it('accepts a DAMAGE_TAKEN reaction trigger naming at least one damage type', () => {
    const fire = '00000000-0000-4000-8000-0000000000f1'
    const cold = '00000000-0000-4000-8000-0000000000f2'
    const damageTaken = {
      id: '00000000-0000-4000-8000-0000000000eb',
      order: 1,
      invocation: {
        kind: 'ACTION',
        triggerCode: 'ACTIVATED',
        activation: { code: 'REACTION', amount: 1 },
        range: { id: 'damage-taken-range', rangeKind: 'SELF' },
        reactionTrigger: { kind: 'DAMAGE_TAKEN', damageTypeIds: [fire, cold] }
      },
      paths: [
        fixedPath(
          'damage-taken-path',
          1,
          'ON_USE',
          singleResultBlock('damage-taken-result', {
            id: 'damage-taken-outcome',
            effectKind: 'CONDITION',
            conditionId: 'damage-taken-condition'
          })
        )
      ]
    }

    expect(effectDtoSchema.parse(damageTaken).invocation).toMatchObject({
      reactionTrigger: { kind: 'DAMAGE_TAKEN', damageTypeIds: [fire, cold] }
    })
    for (const reactionTrigger of [
      { kind: 'DAMAGE_TAKEN', damageTypeIds: [] },
      { kind: 'DAMAGE_TAKEN' },
      { kind: 'DAMAGE_TAKEN', damageTypeIds: ['fire'] }
    ])
      expect(
        effectDtoSchema.safeParse({
          ...damageTaken,
          invocation: { ...damageTaken.invocation, reactionTrigger }
        }).success
      ).toBe(false)
    expect(
      effectDtoSchema.safeParse({
        ...damageTaken,
        invocation: { ...damageTaken.invocation, activation: { code: 'ACTION', amount: 1 } }
      }).success
    ).toBe(false)
  })

  it('accepts only REACTION action movement trigger bindings', () => {
    const reactionEffect = {
      id: '00000000-0000-4000-8000-0000000000e9',
      order: 1,
      invocation: {
        kind: 'ACTION',
        triggerCode: 'ACTIVATED',
        activation: { code: 'REACTION', amount: 1 },
        range: { id: 'reaction-range', rangeKind: 'SELF' },
        reactionTrigger: {
          kind: 'MOVEMENT',
          stage: 'ENTER_REACH',
          perceptionRequirement: null
        }
      },
      paths: [
        fixedPath(
          'reaction-path',
          1,
          'ON_USE',
          singleResultBlock('reaction-result', {
            id: 'reaction-outcome',
            effectKind: 'CONDITION',
            conditionId: 'reaction-condition'
          })
        )
      ]
    }

    const parsed = effectDtoSchema.parse(reactionEffect)
    expect(parsed.invocation).toMatchObject({
      reactionTrigger: {
        kind: 'MOVEMENT',
        stage: 'ENTER_REACH',
        perceptionRequirement: null
      }
    })
    expect(
      effectDtoSchema.safeParse({
        ...reactionEffect,
        invocation: {
          ...reactionEffect.invocation,
          activation: { code: 'ACTION', amount: 1 }
        }
      }).success
    ).toBe(false)
    expect(
      effectDtoSchema.safeParse({
        ...reactionEffect,
        invocation: { ...reactionEffect.invocation, kind: 'PASSIVE' }
      }).success
    ).toBe(false)
  })

  it('parses effects with nested saving throw invocations and fixed paths', () => {
    const parsed = effectDtoSchema.parse({
      id: '00000000-0000-4000-8000-0000000000e2',
      order: 1,
      invocation: {
        triggerCode: 'SAVING_THROW',
        savingThrow: {
          id: 'dex-save',
          dcMethod: 'FIXED_DC',
          abilityDefinitionId: '00000000-0000-0000-0011-000200000000',
          baseDc: 13
        },
        activation: {
          code: 'ACTION',
          amount: 1
        },
        range: {
          id: 'self-range',
          rangeKind: 'SELF'
        }
      },
      paths: [
        fixedPath(
          'burning-hands-direct',
          1,
          'ON_SAVE_FAIL',
          singleResultBlock('burning-hands-result', {
            id: 'burning-hands-direct-entry',
            effectKind: 'DAMAGE',
            damageTypeId: 'fire',
            valueKind: 'DICE',
            scalingKind: 'NONE',
            diceConfig: '3d6'
          })
        )
      ]
    }) as unknown as ParsedEffectForAssertions

    expect(parsed.paths).toHaveLength(1)
    expect(parsed.invocation.triggerCode).toBe('SAVING_THROW')
    expect(parsed.paths[0]).toMatchObject({
      pathCode: 'ON_SAVE_FAIL'
    })
  })

  it('accepts a DAMAGE outcome that takes the triggering weapon damage type, but only in place of a damage type', () => {
    const damage = {
      id: 'weapon-type-damage',
      effectKind: 'DAMAGE',
      valueKind: 'DICE',
      scalingKind: 'NONE',
      diceConfig: '1d6'
    }
    const parse = (outcome: Record<string, unknown>) =>
      pathDtoSchema.safeParse(
        fixedPath('weapon-type-path', 1, 'ON_HIT', singleResultBlock('weapon-type-result', outcome))
      )

    expect(parse({ ...damage, usesTriggeringWeaponDamageType: true }).success).toBe(true)
    expect(parse({ ...damage, damageTypeId: 'fire' }).success).toBe(true)
    expect(
      parse({ ...damage, damageTypeId: 'fire', usesTriggeringWeaponDamageType: false }).success
    ).toBe(true)
    expect(parse(damage).success).toBe(false)
    expect(
      parse({ ...damage, usesTriggeringWeaponDamageType: true, damageTypeId: 'fire' }).success
    ).toBe(false)
    expect(parse({ ...damage, usesTriggeringWeaponDamageType: false }).success).toBe(false)
  })

  it("lets only a passive Effect's fixed ON_HIT damage take the triggering weapon damage type", () => {
    const riderDamage = {
      id: 'rider-damage',
      effectKind: 'DAMAGE',
      usesTriggeringWeaponDamageType: true,
      valueKind: 'DICE',
      scalingKind: 'NONE',
      diceConfig: '1d6'
    }
    const passive = {
      kind: 'PASSIVE',
      triggerCode: 'MELEE_WEAPON_ATTACK',
      range: { id: 'rider-range', rangeKind: 'SPECIAL' }
    }
    const activated = {
      triggerCode: 'MELEE_WEAPON_ATTACK',
      activation: { code: 'ACTION', amount: 1 },
      range: { id: 'rider-range', rangeKind: 'SELF' }
    }
    const effect = (invocation: Record<string, unknown>, path: Record<string, unknown>) =>
      effectDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000000f1',
        order: 1,
        invocation,
        paths: [path]
      }).success
    const placed = (damage: Record<string, unknown>) => ({
      fixed: (pathCode: string) =>
        fixedPath('rider-path', 1, pathCode, singleResultBlock('rider-result', damage)),
      choice: choicePath('rider-path', 1, 'ON_HIT', [
        {
          id: 'rider-option',
          order: 1,
          label: 'Rider option',
          description: 'One damage option.',
          resultBlocks: [singleResultBlock('rider-result', damage)]
        }
      ])
    })
    const rider = placed(riderDamage)
    const named = placed({
      ...riderDamage,
      usesTriggeringWeaponDamageType: false,
      damageTypeId: 'fire'
    })

    // The same placements are valid for damage that names its type.
    expect(effect(passive, named.fixed('ON_CRIT'))).toBe(true)
    expect(effect(activated, named.fixed('ON_HIT'))).toBe(true)
    expect(effect(passive, named.choice)).toBe(true)

    expect(effect(passive, rider.fixed('ON_HIT'))).toBe(true)
    expect(effect(passive, rider.fixed('ON_CRIT'))).toBe(false)
    expect(effect(activated, rider.fixed('ON_HIT'))).toBe(false)
    expect(effect(passive, rider.choice)).toBe(false)
  })

  it('lets only a passive attack rider name the Feature whose attack it rides (SPELLS-33.T5n2)', () => {
    const path = fixedPath(
      'rider-path',
      1,
      'ON_HIT',
      singleResultBlock('rider-result', {
        id: 'rider-damage',
        effectKind: 'DAMAGE',
        damageTypeId: 'fire',
        valueKind: 'DICE',
        scalingKind: 'NONE',
        diceConfig: '1d6'
      })
    )
    const effect = (invocation: Record<string, unknown>) =>
      effectDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000000f2',
        order: 1,
        invocation: { range: { id: 'rider-range', rangeKind: 'SPECIAL' }, ...invocation },
        paths: [path]
      }).success

    expect(
      effect({ kind: 'PASSIVE', triggerCode: 'MELEE_WEAPON_ATTACK', ridesFeatureId: 'ram' })
    ).toBe(true)
    expect(
      effect({
        triggerCode: 'MELEE_WEAPON_ATTACK',
        activation: { code: 'ACTION', amount: 1 },
        ridesFeatureId: 'ram'
      })
    ).toBe(false)
  })

  it('accepts a path gated on the attack roll mode, and rejects an unknown mode', () => {
    const gate = (condition: Record<string, unknown>) => ({
      id: 'gate',
      groups: [
        {
          id: 'gate-group',
          order: 0,
          contexts: [
            {
              id: 'gate-context',
              order: 0,
              subject: 'EQUIPMENT',
              authoringModeKind: 'ALL',
              conditions: [
                {
                  id: 'gate-condition',
                  order: 0,
                  kind: 'PREDICATE',
                  constraint: 'INCLUDE',
                  ...condition
                }
              ]
            }
          ]
        }
      ]
    })
    const parse = (restrictions: Record<string, unknown>) =>
      pathDtoSchema.safeParse(
        fixedPath(
          'gated-path',
          1,
          'ON_HIT',
          singleResultBlock('gated-result', {
            id: 'gated-damage',
            effectKind: 'DAMAGE',
            damageTypeId: 'fire',
            valueKind: 'DICE',
            scalingKind: 'NONE',
            diceConfig: '1d6'
          }),
          { restrictions }
        )
      )

    for (const rollMode of ['ADVANTAGE', 'DISADVANTAGE']) {
      expect(parse(gate({ predicateCode: 'ATTACK_ROLL_MODE', rollMode })).success).toBe(true)
    }
    expect(
      parse(gate({ predicateCode: 'ATTACK_ROLL_MODE', rollMode: 'DISADVANTAGE', negated: true }))
        .success
    ).toBe(true)
    // The wire checks the code's shape; the System's rollMode list decides membership at ingress.
    expect(
      parse(gate({ predicateCode: 'ATTACK_ROLL_MODE', rollMode: 'not_disadvantage' })).success
    ).toBe(false)
    expect(parse(gate({ predicateCode: 'ATTACK_ROLL_MODE' })).success).toBe(false)

    expect(parse(gate({ predicateCode: 'ENEMY_NEAR_TARGET', feet: 5 })).success).toBe(true)
    for (const feet of [0, -5, undefined]) {
      expect(parse(gate({ predicateCode: 'ENEMY_NEAR_TARGET', feet })).success).toBe(false)
    }

    expect(parse(gate({ predicateCode: 'MOVED_TOWARD_TARGET', minFeet: 20 })).success).toBe(true)
    for (const minFeet of [0, -5, undefined]) {
      expect(parse(gate({ predicateCode: 'MOVED_TOWARD_TARGET', minFeet })).success).toBe(false)
    }
    expect(parse(gate({ predicateCode: 'TARGET_HAS_NOT_TAKEN_TURN' })).success).toBe(true)

    for (const requiresDaylight of [true, false]) {
      expect(
        parse(gate({ predicateCode: 'HOLDER_IN_BRIGHT_LIGHT', requiresDaylight })).success
      ).toBe(true)
    }
    expect(parse(gate({ predicateCode: 'HOLDER_IN_BRIGHT_LIGHT' })).success).toBe(false)
  })

  it('lets only an ON_HIT or ON_CRIT path carry restrictions', () => {
    const restrictions = {
      id: 'gate',
      groups: [
        {
          id: 'gate-group',
          order: 0,
          contexts: [
            {
              id: 'gate-context',
              order: 0,
              subject: 'EQUIPMENT',
              authoringModeKind: 'ALL',
              conditions: [
                {
                  id: 'gate-condition',
                  order: 0,
                  kind: 'PREDICATE',
                  constraint: 'INCLUDE',
                  predicateCode: 'ATTACK_ROLL_MODE',
                  rollMode: 'ADVANTAGE'
                }
              ]
            }
          ]
        }
      ]
    }
    const effect = (pathCode: string) =>
      effectDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000000f2',
        order: 1,
        invocation: {
          kind: 'PASSIVE',
          triggerCode: 'MELEE_WEAPON_ATTACK',
          range: { id: 'gate-range', rangeKind: 'SPECIAL' }
        },
        paths: [
          fixedPath(
            'gated-path',
            1,
            pathCode,
            singleResultBlock('gated-result', {
              id: 'gated-damage',
              effectKind: 'DAMAGE',
              damageTypeId: 'fire',
              valueKind: 'DICE',
              scalingKind: 'NONE',
              diceConfig: '1d6'
            }),
            { restrictions }
          )
        ]
      }).success

    expect(effect('ON_HIT')).toBe(true)
    expect(effect('ON_CRIT')).toBe(true)
    expect(effect('ON_SAVE_FAIL')).toBe(false)
    expect(effect('ON_MISS')).toBe(false)
  })

  it('lets a save result path carry restrictions that check only the creature making the save', () => {
    const parse = (pathCode: string, subject: string, condition: Record<string, unknown>) =>
      effectDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000000f4',
        order: 1,
        invocation: {
          triggerCode: 'SAVING_THROW',
          savingThrow: {
            id: 'target-save',
            dcMethod: 'FIXED_DC',
            abilityDefinitionId: '00000000-0000-0000-0011-000200000000',
            baseDc: 15
          },
          activation: { code: 'ACTION', amount: 1 },
          range: { id: 'target-range', rangeKind: 'SELF' }
        },
        paths: [
          fixedPath(
            'target-path',
            1,
            pathCode,
            singleResultBlock('target-result', {
              id: 'target-damage',
              effectKind: 'DAMAGE',
              damageTypeId: 'fire',
              valueKind: 'DICE',
              scalingKind: 'NONE',
              diceConfig: '1d6'
            }),
            {
              restrictions: {
                id: 'target-gate',
                groups: [
                  {
                    id: 'target-group',
                    order: 0,
                    contexts: [
                      {
                        id: 'target-context',
                        order: 0,
                        subject,
                        authoringModeKind: 'ALL',
                        conditions: [
                          { id: 'target-condition', order: 0, kind: 'PREDICATE', ...condition }
                        ]
                      }
                    ]
                  }
                ]
              }
            }
          )
        ]
      })
    const effect = (...given: Parameters<typeof parse>) => parse(...given).success
    const size = {
      constraint: 'INCLUDE',
      predicateCode: 'CREATURE_SIZE',
      authoringModeKind: 'SELECTED',
      sizes: ['MEDIUM']
    }
    const wounded = { constraint: 'INCLUDE', predicateCode: 'TARGET_BELOW_MAXIMUM_HIT_POINTS' }
    const rollMode = {
      constraint: 'INCLUDE',
      predicateCode: 'ATTACK_ROLL_MODE',
      rollMode: 'ADVANTAGE'
    }

    expect(effect('ON_SAVE_FAIL', 'CREATURE', size)).toBe(true)
    expect(effect('ON_SAVE_SUCCESS', 'CREATURE', size)).toBe(true)
    expect(effect('ON_SAVE_FAIL', 'CREATURE', wounded)).toBe(true)
    expect(effect('ON_SAVE_FAIL', 'EQUIPMENT', rollMode)).toBe(false)
    expect(effect('ON_USE', 'CREATURE', size)).toBe(false)

    // Each one the save cannot check is named where it sits.
    const canAct = { constraint: 'INCLUDE', predicateCode: 'CAN_ACT' }
    const refused = (subject: string) =>
      parse('ON_SAVE_FAIL', subject, subject === 'CREATURE' ? canAct : rollMode)
        .error?.issues.filter((issue) => issue.message.includes('A save result can check only'))
        .map((issue) => [issue.path.join('.'), issue.message.split('. ')[1]])
    expect(refused('CREATURE')).toEqual([
      ['paths.0.restrictions.groups.0.contexts.0.conditions.0', 'It cannot check Can Act.']
    ])
    expect(refused('EQUIPMENT')).toEqual([
      ['paths.0.restrictions.groups.0.contexts.0', 'It cannot check Equipment.']
    ])
  })

  it('lets only an ON_HIT or ON_CRIT path carry a once-per-turn usage limit', () => {
    const effect = (pathCode: string, usage: string) =>
      effectDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000000f3',
        order: 1,
        invocation: {
          kind: 'PASSIVE',
          triggerCode: 'MELEE_WEAPON_ATTACK',
          range: { id: 'usage-range', rangeKind: 'SPECIAL' }
        },
        paths: [
          fixedPath(
            'limited-path',
            1,
            pathCode,
            singleResultBlock('limited-result', {
              id: 'limited-damage',
              effectKind: 'DAMAGE',
              damageTypeId: 'fire',
              valueKind: 'DICE',
              scalingKind: 'NONE',
              diceConfig: '1d6'
            }),
            { usage }
          )
        ]
      }).success

    expect(effect('ON_HIT', 'ONCE_PER_TURN')).toBe(true)
    expect(effect('ON_CRIT', 'ONCE_PER_TURN')).toBe(true)
    expect(effect('ON_HIT', 'TWICE_PER_TURN')).toBe(false)
    expect(effect('ON_SAVE_FAIL', 'ONCE_PER_TURN')).toBe(false)
    expect(effect('ON_MISS', 'ONCE_PER_TURN')).toBe(false)
  })

  it('accepts repeat roll influence only on a target-turn-end repeated follow-up save', () => {
    const followUpSave = {
      id: '00000000-0000-4000-8000-0000000000e4',
      effectKind: 'FOLLOW_UP_SAVE',
      timing: 'TARGET_TURN_END',
      repeatRollInfluence: {
        influence: 'DISADVANTAGE',
        when: {
          kind: 'PERCEPTION',
          observer: 'TARGET',
          subject: 'SOURCE',
          requirement: 'SEE'
        }
      },
      savingThrow: {
        id: '00000000-0000-4000-8000-0000000000e5',
        dcMethod: 'FIXED_DC',
        abilityDefinitionId: '00000000-0000-0000-0011-000200000000',
        baseDc: 13
      },
      attempts: { kind: 'ONCE', repeatOnFailure: true },
      onSuccess: { kind: 'END' },
      onFailure: { kind: 'CONTINUE' }
    }
    const conditionOutcome = {
      id: '00000000-0000-4000-8000-0000000000e8',
      effectKind: 'CONDITION',
      conditionId: '00000000-0000-4000-8000-0000000000e9'
    }
    const effect = {
      id: '00000000-0000-4000-8000-0000000000e6',
      order: 1,
      invocation: {
        triggerCode: 'SAVING_THROW',
        savingThrow: {
          id: '00000000-0000-4000-8000-0000000000e7',
          dcMethod: 'FIXED_DC',
          abilityDefinitionId: '00000000-0000-0000-0011-000200000000',
          baseDc: 13
        },
        activation: { code: 'ACTION', amount: 1 },
        range: { id: 'repeat-save-range', rangeKind: 'UNLIMITED' },
        targeting: { selectionKind: 'SINGLE_TARGET', dispositionKind: 'ANY' }
      },
      paths: [
        fixedPath(
          'repeat-save-path',
          1,
          'ON_SAVE_FAIL',
          sequenceResultBlock('repeat-save-result', [conditionOutcome, followUpSave])
        )
      ]
    }

    expect(effectDtoSchema.safeParse(effect).success).toBe(true)
    expect(
      effectDtoSchema.safeParse({
        ...effect,
        paths: [
          fixedPath(
            'repeat-save-path',
            1,
            'ON_SAVE_FAIL',
            sequenceResultBlock('repeat-save-result', [
              conditionOutcome,
              { ...followUpSave, timing: 'TARGET_TURN_START' }
            ])
          )
        ]
      }).success
    ).toBe(false)
  })

  it('accepts a repeat attempt gate only on a target-turn-end repeated save with no roll influence (SPELLS-29.T1a)', () => {
    const when = { kind: 'PERCEPTION', observer: 'TARGET', subject: 'SOURCE', requirement: 'SEE' }
    const followUpSaveDtoSchema = createFollowUpSaveDtoSchema(z.unknown())
    const followUpSave = (overrides: Record<string, unknown>) =>
      followUpSaveDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000000ea',
        effectKind: 'FOLLOW_UP_SAVE',
        timing: 'TARGET_TURN_END',
        repeatAttemptGate: { allow: 'WHEN_UNMET', when },
        savingThrow: {
          id: '00000000-0000-4000-8000-0000000000eb',
          dcMethod: 'SOURCE_SAVE_DC',
          abilityDefinitionId: '00000000-0000-0000-0011-000500000000'
        },
        attempts: { kind: 'ONCE', repeatOnFailure: true },
        onSuccess: { kind: 'END' },
        onFailure: { kind: 'CONTINUE' },
        ...overrides
      }).success

    expect(followUpSave({})).toBe(true)
    expect(followUpSave({ repeatAttemptGate: { allow: 'WHEN_MET', when } })).toBe(true)
    expect(followUpSave({ repeatAttemptGate: { allow: 'ALWAYS', when } })).toBe(false)
    expect(followUpSave({ timing: 'TARGET_TURN_START' })).toBe(false)
    expect(followUpSave({ attempts: { kind: 'ONCE' } })).toBe(false)
    // The immediate-save plan carries no gate, so the schema must not accept one it cannot run.
    const immediateRepeat = {
      timing: 'IMMEDIATE',
      repeatTiming: 'TARGET_TURN_END',
      onFailure: { kind: 'OUTCOMES', endCurrent: false, resultKind: 'SINGLE', outcomes: [] }
    }
    expect(followUpSave({ ...immediateRepeat, repeatAttemptGate: undefined })).toBe(true)
    expect(followUpSave(immediateRepeat)).toBe(false)
    // The runtime carries one perception result per repeated save, so one perception rule at most.
    expect(followUpSave({ repeatRollInfluence: { influence: 'DISADVANTAGE', when } })).toBe(false)
  })

  it('accepts repeat triggers only on a repeated one-time follow-up save', () => {
    const followUpSaveDtoSchema = createFollowUpSaveDtoSchema(z.unknown())
    const trigger = { kind: 'DAMAGE_TAKEN', by: 'ANYONE', rollInfluence: 'ADVANTAGE' }
    const followUpSave = (overrides: Record<string, unknown>) =>
      followUpSaveDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000000ec',
        effectKind: 'FOLLOW_UP_SAVE',
        timing: 'TARGET_TURN_END',
        repeatTriggers: [trigger],
        savingThrow: {
          id: '00000000-0000-4000-8000-0000000000ed',
          dcMethod: 'SOURCE_SAVE_DC',
          abilityDefinitionId: '00000000-0000-0000-0011-000500000000'
        },
        attempts: { kind: 'ONCE', repeatOnFailure: true },
        onSuccess: { kind: 'END' },
        onFailure: { kind: 'CONTINUE' },
        ...overrides
      }).success

    expect(followUpSave({})).toBe(true)
    expect(followUpSave({ repeatTriggers: [{ kind: 'DAMAGE_TAKEN', by: 'SOURCE_SIDE' }] })).toBe(
      true
    )
    expect(followUpSave({ repeatTriggers: [] })).toBe(false)
    expect(followUpSave({ repeatTriggers: [{ ...trigger, kind: 'HOLDER_ACTION' }] })).toBe(false)
    // The schema checks a System code's shape; the System's rollInfluence list decides membership.
    expect(followUpSave({ repeatTriggers: [{ ...trigger, rollInfluence: 'maybe' }] })).toBe(false)
    expect(followUpSave({ attempts: { kind: 'ONCE' } })).toBe(false)
  })

  it('makes an ON_TRIGGERS_ONLY save only on repeat triggers (D176)', () => {
    const followUpSaveDtoSchema = createFollowUpSaveDtoSchema(z.unknown())
    const when = { kind: 'PERCEPTION', observer: 'TARGET', subject: 'SOURCE', requirement: 'SEE' }
    const followUpSave = (overrides: Record<string, unknown>) =>
      followUpSaveDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000000ee',
        effectKind: 'FOLLOW_UP_SAVE',
        timing: 'ON_TRIGGERS_ONLY',
        repeatTriggers: [{ kind: 'DAMAGE_TAKEN', by: 'SOURCE_SIDE' }],
        savingThrow: {
          id: '00000000-0000-4000-8000-0000000000ef',
          dcMethod: 'SOURCE_SAVE_DC',
          abilityDefinitionId: '00000000-0000-0000-0011-000500000000'
        },
        attempts: { kind: 'ONCE', repeatOnFailure: true },
        onSuccess: { kind: 'END' },
        onFailure: { kind: 'CONTINUE' },
        ...overrides
      }).success

    expect(followUpSave({})).toBe(true)
    expect(followUpSave({ repeatTriggers: undefined })).toBe(false)
    expect(followUpSave({ attempts: { kind: 'ONCE' } })).toBe(false)
    expect(followUpSave({ repeatRollInfluence: { influence: 'ADVANTAGE', when } })).toBe(false)
    expect(followUpSave({ repeatAttemptGate: { allow: 'WHEN_MET', when } })).toBe(false)
    // It is a first timing only: an immediate save cannot repeat "only on triggers".
    expect(followUpSave({ timing: 'IMMEDIATE', repeatTiming: 'ON_TRIGGERS_ONLY' })).toBe(false)
  })

  it('parses passive effects with saving throw invocations', () => {
    const parsed = effectDtoSchema.parse({
      id: '00000000-0000-4000-8000-0000000000e3',
      order: 1,
      invocation: {
        kind: 'PASSIVE',
        triggerCode: 'SAVING_THROW',
        savingThrow: {
          id: 'spirit-guardians-save',
          dcMethod: 'FIXED_DC',
          abilityDefinitionId: '00000000-0000-0000-0011-000500000000',
          baseDc: 15
        },
        range: {
          id: 'spirit-guardians-range',
          rangeKind: 'SELF'
        },
        shape: {
          id: 'spirit-guardians-shape',
          shapeKind: 'SPHERE',
          radius: {
            amount: 15,
            unit: 'FEET'
          }
        }
      },
      paths: [
        fixedPath(
          'spirit-guardians-save-fail',
          1,
          'ON_SAVE_FAIL',
          singleResultBlock('spirit-guardians-save-fail-result', {
            id: 'spirit-guardians-save-fail-entry',
            effectKind: 'DAMAGE',
            damageTypeId: 'radiant',
            valueKind: 'DICE',
            scalingKind: 'NONE',
            diceConfig: '3d8'
          })
        ),
        fixedPath(
          'spirit-guardians-save-success',
          2,
          'ON_SAVE_SUCCESS',
          singleResultBlock('spirit-guardians-save-success-result', {
            id: 'spirit-guardians-save-success-entry',
            effectKind: 'DAMAGE',
            damageTypeId: 'radiant',
            valueKind: 'DICE',
            scalingKind: 'NONE',
            diceConfig: '3d8'
          })
        )
      ]
    }) as unknown as ParsedEffectForAssertions

    expect(parsed.invocation.kind).toBe('PASSIVE')
    expect(parsed.invocation.triggerCode).toBe('SAVING_THROW')
    expect('savingThrow' in parsed.invocation).toBe(true)
  })

  it('parses labeled choice options and roll-table rows for authored copy', () => {
    // Every face of the table's 1d4 has a row, as publication requires (ATTACK-16.T1a).
    const coveringRows = [2, 3, 4].map((rollValue) => ({
      id: `choice-copy-roll-entry-${rollValue}`,
      order: rollValue,
      rollValue,
      resolutionKind: 'RESULT',
      resultBlocks: [
        singleResultBlock(`choice-copy-roll-result-${rollValue}`, {
          id: `choice-copy-roll-outcome-${rollValue}`,
          effectKind: 'MANUAL_ADJUDICATION',
          label: 'Other Result',
          instructions: 'Resolve the selected table result.',
          reasonCode: 'NARRATIVE_JUDGMENT'
        })
      ]
    }))
    const parsed = effectDtoSchema.parse({
      id: '00000000-0000-4000-8000-0000000000e4',
      order: 1,
      invocation: {
        triggerCode: 'RANGED_SPELL_ATTACK',
        activation: {
          code: 'ACTION',
          amount: 1
        },
        range: {
          id: 'choice-copy-range',
          rangeKind: 'DISTANCE',
          amount: 30,
          unit: 'FEET'
        }
      },
      paths: [
        choicePath('choice-copy-direct', 1, 'ON_HIT', [
          {
            id: 'choice-copy-direct-option',
            order: 1,
            label: 'Primary Result',
            description: 'The main outcome when the effect resolves.',
            resultBlocks: [
              singleResultBlock('choice-copy-direct-result', {
                id: 'choice-copy-direct-entry',
                effectKind: 'DAMAGE',
                damageTypeId: 'fire',
                valueKind: 'FIXED',
                scalingKind: 'NONE',
                amount: 10
              })
            ]
          }
        ]),
        exactRollTablePath('choice-copy-roll', 2, 'ON_HIT', [
          {
            id: 'choice-copy-roll-entry',
            order: 1,
            rollValue: 1,
            resolutionKind: 'RESULT',
            resultBlocks: [
              singleResultBlock('choice-copy-roll-result', {
                id: 'choice-copy-roll-outcome',
                effectKind: 'MANUAL_ADJUDICATION',
                label: 'Primary Result',
                instructions: 'Resolve the selected table result.',
                reasonCode: 'NARRATIVE_JUDGMENT'
              })
            ]
          },
          ...coveringRows
        ])
      ]
    }) as unknown as ParsedEffectForAssertions

    expect(parsed.paths[0]?.results?.[0]).toMatchObject({
      label: 'Primary Result',
      description: 'The main outcome when the effect resolves.'
    })

    expect(parsed.paths[1]?.results?.[0]).not.toHaveProperty('label')
    expect(parsed.paths[1]?.results?.[0]).not.toHaveProperty('description')
  })

  it('parses non-damage outcome families such as apply-grant and rule fallbacks', () => {
    const parsed = effectDtoSchema.parse({
      id: '00000000-0000-4000-8000-0000000000e5',
      order: 1,
      invocation: {
        triggerCode: 'RANGED_SPELL_ATTACK',
        activation: {
          code: 'REACTION',
          amount: 1
        },
        range: {
          id: 'shield-range',
          rangeKind: 'SELF'
        }
      },
      paths: [
        {
          id: 'shield-grant',
          order: 1,
          pathCode: 'ON_CAST',
          groupType: 'SINGLE',
          selectionKind: 'FIXED',
          // Two paths of one case are one path (ADR 0043), so the fallback is the second block.
          results: [
            singleResultBlock('shield-grant-result', {
              id: 'shield-grant-entry',
              effectKind: 'APPLY_GRANT',
              grants: {
                modifiers: [
                  {
                    grantKind: 'MODIFIER_GRANT',
                    id: 'shield-ac-bonus',
                    order: 1,
                    selectionKind: 'GRANTED',
                    valueDomainCode: 'ARMOR_CLASS',
                    domain: {},
                    modifierKind: 'BONUS',
                    scope: 'GLOBAL',
                    payload: {
                      valueKind: 'FIXED',
                      amount: 5
                    }
                  }
                ]
              }
            }),
            singleResultBlock(
              'shield-rule-result',
              {
                id: 'shield-rule-entry',
                effectKind: 'MANUAL_ADJUDICATION',
                label: 'Shield rule fallback',
                instructions: 'Resolve the shield rule that is not represented by the typed grant.',
                reasonCode: 'NARRATIVE_JUDGMENT'
              },
              { order: 2 }
            )
          ]
        }
      ]
    }) as unknown as ParsedEffectForAssertions

    expect(parsed.paths[0]?.results?.map((block) => block.outcomes?.[0]?.effectKind)).toEqual([
      'APPLY_GRANT',
      'MANUAL_ADJUDICATION'
    ])
  })

  it('parses result-block lifecycle metadata and sequential outcomes', () => {
    const parsed = effectDtoSchema.parse({
      id: '00000000-0000-4000-8000-0000000000e6',
      order: 1,
      invocation: {
        triggerCode: 'SAVING_THROW',
        savingThrow: {
          id: 'wis-save',
          dcMethod: 'FIXED_DC',
          abilityDefinitionId: '00000000-0000-0000-0011-000500000000',
          baseDc: 14
        },
        activation: {
          code: 'ACTION',
          amount: 1
        },
        range: {
          id: 'dw-range',
          rangeKind: 'DISTANCE',
          amount: 60,
          unit: 'FEET'
        }
      },
      paths: [
        fixedPath(
          'dw-sequence',
          1,
          'ON_SAVE_FAIL',
          sequenceResultBlock(
            'dw-sequence-result',
            [
              {
                id: 'dw-damage-entry',
                effectKind: 'DAMAGE',
                damageTypeId: 'psychic',
                valueKind: 'DICE',
                scalingKind: 'NONE',
                diceConfig: '3d6'
              },
              {
                id: 'dw-move-entry',
                effectKind: 'FORCED_MOVEMENT',
                direction: 'AWAY_FROM_SOURCE',
                distanceMode: 'UP_TO_SPEED',
                actionEconomy: 'REACTION'
              }
            ],
            {
              lifecycle: {
                recurringKind: 'NONE',
                endTriggers: [
                  { event: 'LIFECYCLE', timing: 'CONSUME', code: 'ON_ATTACK_ROLL' },
                  { event: 'LIFECYCLE', timing: 'END', code: 'ON_CAST_SPELL' }
                ]
              }
            }
          )
        )
      ]
    }) as {
      paths?: Array<{
        results?: Array<{
          outcomes?: Array<{
            effectKind?: string
          }>
          lifecycle?: { endTriggers?: unknown[] }
        }>
      }>
    }

    expect(parsed.paths?.[0]?.results?.[0]).toMatchObject({
      outcomes: [{ effectKind: 'DAMAGE' }, { effectKind: 'FORCED_MOVEMENT' }],
      lifecycle: {
        endTriggers: [
          { event: 'LIFECYCLE', timing: 'CONSUME', code: 'ON_ATTACK_ROLL' },
          { event: 'LIFECYCLE', timing: 'END', code: 'ON_CAST_SPELL' }
        ]
      }
    }) as unknown as ParsedEffectForAssertions
  })

  it('parses activated feature-style effects with on-use healing bonuses', () => {
    const parsed = effectDtoSchema.parse({
      id: '00000000-0000-4000-8000-0000000000e7',
      order: 1,
      invocation: {
        triggerCode: 'ACTIVATED',
        activation: {
          code: 'BONUS_ACTION',
          amount: 1
        },
        range: {
          id: 'second-wind-range',
          rangeKind: 'SELF'
        },
        targeting: {
          selectionKind: 'SELF'
        }
      },
      paths: [
        fixedPath(
          'second-wind-heal',
          1,
          'ON_USE',
          singleResultBlock('second-wind-result', {
            id: 'second-wind-heal-entry',
            effectKind: 'HEAL',
            valueKind: 'DICE',
            scalingKind: 'NONE',
            diceConfig: '1d10',
            bonuses: [
              {
                id: 'second-wind-fighter-level',
                bonusKind: 'CLASS_LEVEL',
                classId: 'fighter',
                order: 1
              }
            ]
          })
        )
      ]
    }) as {
      paths?: Array<{
        pathCode?: string
        results?: Array<{
          outcomes?: Array<{
            bonuses?: Array<{ bonusKind?: string; classId?: string }>
          }>
        }>
      }>
    }

    expect(parsed.paths?.[0]?.pathCode).toBe('ON_USE')
    expect(parsed.paths?.[0]?.results?.[0]?.outcomes?.[0]?.bonuses?.[0]).toMatchObject({
      bonusKind: 'CLASS_LEVEL',
      classId: 'fighter'
    })
  })

  it('parses long-cast spell effects with separate activation and casting time layers', () => {
    const parsed = spellAuthoredDtoSchema.parse({
      kind: 'SPELL',
      id: 'find-familiar',
      label: 'Find Familiar',
      description: 'You gain the service of a familiar.',
      castingTime: {
        unit: 'HOUR',
        amount: 1
      },
      level: 1,
      classIds: ['wizard'],
      magicSchoolId: 'conjuration',
      attributes: ['RITUAL'],
      components: ['VERBAL', 'SOMATIC', 'MATERIAL'],
      effects: [
        {
          id: '00000000-0000-4000-8000-0000000000e8',
          order: 1,
          invocation: {
            triggerCode: 'ACTIVATED',
            activation: {
              code: 'ACTION',
              amount: 1
            },
            range: {
              id: 'find-familiar-range',
              rangeKind: 'DISTANCE',
              amount: 10,
              unit: 'FEET'
            },
            targeting: {
              selectionKind: 'AREA_CONTENTS'
            }
          },
          paths: [
            fixedPath(
              'find-familiar-path',
              1,
              'ON_USE',
              singleResultBlock(
                'find-familiar-result',
                {
                  id: 'find-familiar-entry',
                  effectKind: 'MANIFEST',
                  manifestKind: 'CREATURE'
                },
                {
                  duration: {
                    id: 'find-familiar-duration',
                    durationKind: 'UNTIL_DISPELLED'
                  }
                }
              )
            )
          ]
        }
      ],
      userId: 'user-1',
      systemId: 'system-1'
    }) as {
      effects?: Array<{
        invocation?: { activation?: { code?: string; amount?: number } }
        paths?: Array<{
          results?: Array<{
            outcomes?: Array<{ effectKind?: string; manifestKind?: string }>
          }>
        }>
      }>
    }

    expect(parsed.effects?.[0]?.invocation?.activation).toMatchObject({
      code: 'ACTION',
      amount: 1
    })
    expect((parsed as { components?: string[] }).components).toEqual([
      'VERBAL',
      'SOMATIC',
      'MATERIAL'
    ])
    expect(parsed.effects?.[0]?.paths?.[0]?.results?.[0]?.outcomes?.[0]).toMatchObject({
      effectKind: 'MANIFEST',
      manifestKind: 'CREATURE'
    })
  })

  it('rejects non-UUID Effect entry points before authored domain evaluation', () => {
    expect(
      effectDtoSchema.safeParse({
        id: 'not-an-effect-uuid',
        order: 1,
        invocation: {
          triggerCode: 'ACTIVATED',
          activation: { code: 'ACTION', amount: 1 },
          range: { id: 'invalid-effect-range', rangeKind: 'SELF' }
        },
        paths: [
          fixedPath(
            'invalid-effect-path',
            1,
            'ON_USE',
            singleResultBlock('invalid-effect-result', {
              id: 'invalid-effect-outcome',
              effectKind: 'MANUAL_ADJUDICATION',
              label: 'Manual resolution',
              instructions: 'Resolve at the table.',
              reasonCode: 'NARRATIVE_JUDGMENT'
            })
          )
        ]
      }).success
    ).toBe(false)
  })
})

describe('a failed save whose margin picks its result (RULES-9.5)', () => {
  const id = (suffix: string) => `00000000-0000-4000-8000-0000000000${suffix}`
  const row = (suffix: string, failedBy: number) => ({
    id: id(`${suffix}1`),
    order: failedBy,
    failedBy,
    resultBlocks: [
      singleResultBlock(id(`${suffix}2`), {
        id: id(`${suffix}3`),
        effectKind: 'CONDITION',
        conditionId: id('f9')
      })
    ]
  })
  const effectWith = (
    results: unknown[],
    { pathCode = 'ON_SAVE_FAIL', triggerCode = 'SAVING_THROW' } = {}
  ) => ({
    id: id('f4'),
    order: 1,
    invocation: {
      triggerCode,
      savingThrow: {
        id: id('f5'),
        dcMethod: 'FIXED_DC',
        abilityDefinitionId: '00000000-0000-0000-0011-000200000000',
        baseDc: 11
      },
      activation: { code: 'ACTION', amount: 1 },
      range: { id: 'margin-range', rangeKind: 'SELF' }
    },
    paths: [
      {
        id: id('f6'),
        order: 1,
        pathCode,
        groupType: 'SEQUENTIAL',
        originKind: 'SOURCE',
        selectionKind: 'FAILED_BY_TIERS',
        results
      }
    ]
  })
  const issuesOf = (effect: unknown) => effectDtoSchema.safeParse(effect).error?.issues ?? []

  it('keeps the rows of a saving throw’s failed result', () => {
    const results = [row('a', 1), row('b', 5)]
    expect(effectDtoSchema.parse(effectWith(results)).paths[0]).toMatchObject({
      selectionKind: 'FAILED_BY_TIERS',
      results
    })
  })

  it.each([
    ['a successful save', { pathCode: 'ON_SAVE_SUCCESS' }],
    ['an action that is not a saving throw', { triggerCode: 'ACTIVATED' }]
  ])('refuses rows on %s', (_label, options) => {
    expect(issuesOf(effectWith([row('a', 1)], options)).map(({ message }) => message)).toContain(
      'Only the On Save Failure path of a saving throw can pick its result by Failed By.'
    )
  })

  it('requires a row every failed save reaches', () => {
    expect(issuesOf(effectWith([row('b', 5)])).map(({ message }) => message)).toEqual([
      'Add a row that is failed by 1 or more, so every failed save has a result.'
    ])
  })

  it('refuses two rows for the same margin', () => {
    expect(
      issuesOf(effectWith([row('a', 1), row('b', 5), row('c', 5)])).map(({ message }) => message)
    ).toEqual(['Two rows are failed by 5 or more. Give each row its own number.'])
  })

  it.each([0, 31, 2.5])('refuses a row that is failed by %d', (failedBy) => {
    expect(effectDtoSchema.safeParse(effectWith([row('a', 1), row('b', failedBy)])).success).toBe(
      false
    )
  })
})

describe('a follow-up save whose margin picks its result (RULES-9)', () => {
  const id = (suffix: string) => `00000000-0000-4000-8000-0000000001${suffix}`
  const wake = [{ event: 'DAMAGE_TAKEN', by: 'ANYONE' }]
  const asleep = {
    id: id('a1'),
    effectKind: 'CONDITION',
    conditionId: id('f9'),
    duration: { id: id('a2'), durationKind: 'MINUTE', amount: 1 },
    endTriggers: wake
  }
  const band = (...outcomes: unknown[]) => ({
    endCurrent: false,
    resultKind: 'SEQUENCE',
    outcomes
  })
  const row = (suffix: string, failedBy: number, ...outcomes: unknown[]) => ({
    id: id(suffix),
    order: failedBy,
    failedBy,
    ...band(...outcomes)
  })
  const rows = (...results: unknown[]) => ({ kind: 'FAILED_BY_TIERS', results })
  const save = (change: Record<string, unknown> = {}) => ({
    id: id('b1'),
    effectKind: 'FOLLOW_UP_SAVE',
    timing: 'IMMEDIATE',
    savingThrow: {
      id: id('b2'),
      dcMethod: 'FIXED_DC',
      abilityDefinitionId: '00000000-0000-0000-0011-000200000000',
      baseDc: 11
    },
    attempts: { kind: 'ONCE' },
    onSuccess: { kind: 'END' },
    onFailure: rows(row('c1', 1), row('c2', 5, asleep)),
    ...change
  })
  const effectWith = (outcome: { id: string }) => ({
    id: id('d1'),
    order: 1,
    invocation: {
      kind: 'ACTION',
      triggerCode: 'ACTIVATED',
      activation: { code: 'ACTION', amount: 1 },
      range: { id: id('d2'), rangeKind: 'SELF' }
    },
    paths: [fixedPath(id('d3'), 1, 'ON_USE', singleResultBlock(id('d4'), outcome))]
  })
  const messages = (outcome: { id: string }) =>
    effectDtoSchema.safeParse(effectWith(outcome)).error?.issues.map(({ message }) => message) ?? []

  it('keeps the rows and the events that end one of their conditions', () => {
    const parsed = effectDtoSchema.parse(effectWith(save()))
    expect(parsed.paths[0]).toMatchObject({ results: [{ outcomes: [save()] }] })
  })

  it.each([
    ['timed later', { timing: 'TARGET_TURN_END' }],
    ['that repeats', { attempts: { kind: 'ONCE', repeatOnFailure: true } }]
  ])('refuses rows on a save %s', (_label, change) => {
    expect(messages(save({ ...change, onFailure: rows(row('c1', 1)) }))).toContain(
      'Only an immediate follow-up save made once can pick its result by Failed By.'
    )
  })

  it('requires a row every failure reaches, and one row for each margin', () => {
    expect(messages(save({ onFailure: rows(row('c2', 5)) }))).toEqual([
      'Add a row that is failed by 1 or more, so every failed save has a result.'
    ])
    expect(messages(save({ onFailure: rows(row('c1', 1), row('c2', 5), row('c3', 5)) }))).toEqual([
      'Two rows are failed by 5 or more. Give each row its own number.'
    ])
  })

  it('refuses rows on a success', () => {
    expect(messages(save({ onSuccess: rows(row('c1', 1)) }))).not.toEqual([])
  })

  it('does not keep a stored failure margin rider', () => {
    const parsed = effectDtoSchema.safeParse(
      effectWith(save({ failureMarginRider: { id: id('e1'), failedBy: 5, outcomes: [asleep] } }))
    )
    expect(JSON.stringify(parsed.data ?? {})).not.toContain('failureMarginRider')
  })

  const MISPLACED =
    'End On works only on a condition in the On Failure result of an immediate follow-up save made once. Remove it here, or use the result’s Ends early when.'
  it.each([
    ['a result of the effect itself', asleep],
    ['a successful save', save({ onSuccess: { kind: 'OUTCOMES', ...band(asleep) } })],
    [
      'a save timed later',
      save({ timing: 'TARGET_TURN_END', onFailure: { kind: 'OUTCOMES', ...band(asleep) } })
    ]
  ])('refuses events that end a condition in %s', (_label, outcome) => {
    expect(messages(outcome)).toContain(MISPLACED)
  })

  it('asks for a duration when a condition ends on events but has none', () => {
    const { duration: _duration, ...untimed } = asleep
    expect(messages(save({ onFailure: { kind: 'OUTCOMES', ...band(untimed) } }))).toEqual([
      'Give this condition a duration. End On ends it before that time is up.'
    ])
  })
})

describe('roll-table coverage (ATTACK-16.T1a)', () => {
  const resultRow = (
    id: string,
    roll: { rollRange: [number, number] } | { rollValue: number }
  ) => ({
    id,
    order: 'rollValue' in roll ? roll.rollValue : roll.rollRange[0],
    ...roll,
    resolutionKind: 'RESULT',
    resultBlocks: [
      singleResultBlock(`${id}-result`, {
        id: `${id}-outcome`,
        effectKind: 'MANUAL_ADJUDICATION',
        label: 'Table result',
        instructions: 'Resolve the rolled row.',
        reasonCode: 'NARRATIVE_JUDGMENT'
      })
    ]
  })
  // A homebrew shock table: 1d6 by range.
  const rangeTable = (dieConfig: string, ranges: [number, number][]) => ({
    id: '00000000-0000-4000-8000-0000000001a1',
    order: 1,
    invocation: {
      triggerCode: 'SAVING_THROW',
      savingThrow: {
        id: '00000000-0000-4000-8000-0000000001a2',
        dcMethod: 'FIXED_DC',
        abilityDefinitionId: '00000000-0000-0000-0011-000200000000',
        baseDc: 15
      },
      activation: { code: 'ACTION', amount: 1 },
      range: { id: 'shock-range', rangeKind: 'SELF' }
    },
    paths: [
      {
        id: 'shock-table',
        order: 1,
        pathCode: 'ON_SAVE_FAIL',
        groupType: 'SINGLE',
        selectionKind: 'ROLL_TABLE',
        rollTableKind: 'RANGE',
        dieConfig,
        results: ranges.map((rollRange, index) =>
          resultRow(`shock-row-${index + 1}`, { rollRange })
        )
      }
    ]
  })
  const exactTable = (rows: Record<string, unknown>[]) => ({
    ...rangeTable('1d4', []),
    paths: [exactRollTablePath('shock-exact', 1, 'ON_SAVE_FAIL', rows)]
  })
  const issuesOf = (effect: unknown) => {
    const result = effectDtoSchema.safeParse(effect)
    return result.success ? [] : result.error.issues.map(({ path, message }) => ({ path, message }))
  }

  it('publishes a range table whose rows cover every face of its dice exactly once', () => {
    expect(
      issuesOf(
        rangeTable('1d6', [
          [1, 2],
          [3, 5],
          [6, 6]
        ])
      )
    ).toEqual([])
    expect(
      issuesOf(
        rangeTable('2d6', [
          [2, 6],
          [7, 7],
          [8, 12]
        ])
      )
    ).toEqual([])
  })

  it('publishes an exact table whose repeat row covers its own face (Prismatic Spray shape)', () => {
    expect(
      issuesOf(
        exactTable([
          resultRow('exact-1', { rollValue: 1 }),
          resultRow('exact-2', { rollValue: 2 }),
          resultRow('exact-3', { rollValue: 3 }),
          {
            id: 'exact-4',
            order: 4,
            rollValue: 4,
            resolutionKind: 'REPEAT_TABLE',
            repeat: { count: 2, rerollValues: [{ id: 'exact-4-reroll', order: 1, value: 4 }] }
          }
        ])
      )
    ).toEqual([])
  })

  it.each([
    [
      'leaves a face uncovered',
      [
        [1, 2],
        [4, 6]
      ],
      'Roll-table rows must cover every roll of 1d6 exactly once: no row covers 3.'
    ],
    [
      'covers a face twice',
      [
        [1, 3],
        [3, 6]
      ],
      'Roll-table rows must cover every roll of 1d6 exactly once: more than one row covers 3.'
    ],
    [
      'reaches past the dice',
      [
        [1, 3],
        [4, 7]
      ],
      'Roll-table rows must cover every roll of 1d6 exactly once: 7 is outside 1–6.'
    ],
    [
      'reaches below the dice',
      [
        [0, 3],
        [4, 6]
      ],
      'Roll-table rows must cover every roll of 1d6 exactly once: 0 is outside 1–6.'
    ],
    [
      'runs backwards',
      [
        [1, 3],
        [6, 4]
      ],
      'Roll-table row ranges must run from low to high in whole numbers.'
    ]
  ] as const)('refuses a range table that %s', (_label, ranges, message) => {
    expect(
      issuesOf(
        rangeTable(
          '1d6',
          ranges.map(([low, high]) => [low, high])
        )
      )
    ).toEqual([{ path: ['paths', 0, 'results'], message }])
  })

  it('refuses an exact table that leaves a face uncovered', () => {
    expect(
      issuesOf(
        exactTable([
          resultRow('exact-1', { rollValue: 1 }),
          resultRow('exact-2', { rollValue: 2 }),
          resultRow('exact-4', { rollValue: 4 })
        ])
      )
    ).toEqual([
      {
        path: ['paths', 0, 'results'],
        message: 'Roll-table rows must cover every roll of 1d4 exactly once: no row covers 3.'
      }
    ])
  })

  it.each(['d', '1d6+1', '2d6kh1', '1d6 + 1d4'])(
    'refuses a table rolled on %s, which is not one plain dice term',
    (dieConfig) => {
      expect(issuesOf(rangeTable(dieConfig, [[1, 6]]))).toEqual([
        {
          path: ['paths', 0, 'dieConfig'],
          message: 'A roll table rolls one plain dice term, such as 1d10 or 2d6.'
        }
      ])
    }
  )
})

describe('single-target self policy (D99)', () => {
  it.each(['ALLOWED', 'WARN', 'REFUSED'])('keeps self: %s on a single target', (self) => {
    const targeting = { selectionKind: 'SINGLE_TARGET', dispositionKind: 'ANY', self }

    expect(targetingDtoSchema.parse(targeting)).toEqual(targeting)
  })

  it('rejects a self policy that is not one of the three', () => {
    const targeting = { selectionKind: 'SINGLE_TARGET', dispositionKind: 'ANY' }

    expect(targetingDtoSchema.safeParse({ ...targeting, self: 'yes' }).success).toBe(false)
    expect(targetingDtoSchema.safeParse({ ...targeting, self: true }).success).toBe(false)
  })
})

describe('single-target size limit (D152)', () => {
  const targeting = { selectionKind: 'SINGLE_TARGET', dispositionKind: 'HOSTILE' }

  it.each([0, 1])('keeps a limit of %i steps above the actor', (stepsAboveActor) => {
    const limited = { ...targeting, sizeLimit: { stepsAboveActor } }

    expect(targetingDtoSchema.parse(limited)).toEqual(limited)
  })

  it('rejects a negative or fractional limit', () => {
    for (const stepsAboveActor of [-1, 0.5])
      expect(
        targetingDtoSchema.safeParse({ ...targeting, sizeLimit: { stepsAboveActor } }).success
      ).toBe(false)
  })
})

describe('hit-point gate, hit-point tiers and kill (SPELLS-4.T2i)', () => {
  const kill = { id: '00000000-0000-4000-8000-0000000001a1', effectKind: 'KILL' }
  const gated = (gate: unknown) => ({
    id: '00000000-0000-4000-8000-0000000001a2',
    order: 1,
    invocation: {
      triggerCode: 'ACTIVATED',
      activation: { code: 'ACTION', amount: 1 },
      range: { id: 'gate-range', rangeKind: 'SELF' }
    },
    paths: [
      fixedPath(
        '00000000-0000-4000-8000-0000000001a3',
        1,
        'ON_USE',
        singleResultBlock('00000000-0000-4000-8000-0000000001a4', kill, { gate })
      )
    ]
  })

  it('keeps a whole-number hit-point gate around a kill', () => {
    const gate = { kind: 'TARGET_HIT_POINTS_AT_MOST', amount: 100 }
    expect(effectDtoSchema.parse(gated(gate)).paths[0]).toMatchObject({
      results: [{ order: 1, gate, outcomes: [{ effectKind: 'KILL' }] }]
    })
  })

  it('keeps an at-least hit-point gate', () => {
    const gate = { kind: 'TARGET_HIT_POINTS_AT_LEAST', amount: 1 }
    expect(effectDtoSchema.parse(gated(gate)).paths[0]).toMatchObject({
      results: [{ order: 1, gate }]
    })
  })

  describe('reduced-to-0 gate', () => {
    const gate = {
      kind: 'REDUCED_TO_ZERO_BY',
      damageOutcomeId: '00000000-0000-4000-8000-0000000001b1'
    }
    const damage = {
      id: gate.damageOutcomeId,
      effectKind: 'DAMAGE',
      valueKind: 'FIXED',
      amount: 3,
      damageTypeId: '00000000-0000-4000-8000-0000000001b2',
      scalingKind: 'NONE'
    }
    const withResults = (results: Record<string, unknown>[]) => {
      const effect = gated(gate)
      return { ...effect, paths: [{ ...effect.paths[0], results }] }
    }
    const gatedKill = singleResultBlock('00000000-0000-4000-8000-0000000001a4', kill, { gate })

    it('keeps a reduced-to-0 gate naming the damage outcome it follows', () => {
      const effect = withResults([
        sequenceResultBlock('00000000-0000-4000-8000-0000000001a4', [damage, kill], { gate })
      ])
      expect(effectDtoSchema.parse(effect).paths[0]).toMatchObject({
        results: [{ order: 1, gate }]
      })
    })

    it('keeps a gate naming damage of another block of the same result (ADR 0043)', () => {
      const effect = withResults([
        singleResultBlock('00000000-0000-4000-8000-0000000001b3', damage),
        { ...gatedKill, order: 2 }
      ])
      expect(effectDtoSchema.parse(effect).paths[0]).toMatchObject({
        results: [{ order: 1 }, { order: 2, gate }]
      })
    })

    it('refuses a gate naming a damage outcome the result does not author', () => {
      expect(effectDtoSchema.safeParse(gated(gate)).error?.issues).toMatchObject([
        {
          path: ['paths', 0],
          message: 'A reduced-to-0 gate names a damage outcome of the same result.'
        }
      ])
    })
  })

  it.each([
    ['a zero amount', { kind: 'TARGET_HIT_POINTS_AT_MOST', amount: 0 }],
    ['a fractional amount', { kind: 'TARGET_HIT_POINTS_AT_MOST', amount: 1.5 }],
    ['an unknown kind', { kind: 'TARGET_IS_BLOODIED', amount: 10 }],
    ['a reduced-to-0 gate without its damage outcome', { kind: 'REDUCED_TO_ZERO_BY' }],
    ['a reduced-to-0 gate with a hit-point amount', { kind: 'REDUCED_TO_ZERO_BY', amount: 5 }]
  ])('refuses a gate with %s', (_label, gate) => {
    expect(effectDtoSchema.safeParse(gated(gate)).success).toBe(false)
  })

  it('parses hit-point tiers whose rows each carry their own result block', () => {
    const effect = gated({ kind: 'TARGET_HIT_POINTS_AT_MOST', amount: 1 })
    const parsed = effectDtoSchema.safeParse({
      ...effect,
      paths: [
        {
          id: '00000000-0000-4000-8000-0000000001a5',
          order: 1,
          pathCode: 'ON_USE',
          groupType: 'SINGLE',
          selectionKind: 'HIT_POINT_TIERS',
          results: [
            {
              id: '00000000-0000-4000-8000-0000000001a6',
              order: 1,
              atMost: 20,
              resultBlocks: [singleResultBlock('00000000-0000-4000-8000-0000000001a7', kill)]
            }
          ]
        }
      ]
    })
    expect(parsed.success, JSON.stringify(parsed)).toBe(true)
  })
  it.each([
    ['a fixed path', { groupType: 'SINGLE', selectionKind: 'FIXED' }],
    ['a choice', { groupType: 'CHOICE', selectionKind: 'CHOICE' }],
    [
      'a roll table',
      { groupType: 'SINGLE', selectionKind: 'ROLL_TABLE', rollTableKind: 'EXACT', dieConfig: '1d4' }
    ],
    ['hit-point tiers', { groupType: 'SINGLE', selectionKind: 'HIT_POINT_TIERS' }]
  ])('rejects %s whose result list is empty', (_label, selection) => {
    const parsed = pathDtoSchema.safeParse({
      id: '00000000-0000-4000-8000-0000000001b1',
      order: 1,
      pathCode: 'ON_USE',
      ...selection,
      results: []
    })
    expect(parsed.success).toBe(false)
    expect(JSON.stringify(parsed.error?.issues)).toContain('too_small')
  })

  it('rejects a tier that holds no result block', () => {
    const tiers = (resultBlocks: unknown[]) =>
      pathDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000001b2',
        order: 1,
        pathCode: 'ON_USE',
        groupType: 'SINGLE',
        selectionKind: 'HIT_POINT_TIERS',
        results: [
          { id: '00000000-0000-4000-8000-0000000001b3', order: 1, atMost: 20, resultBlocks }
        ]
      })
    expect(tiers([singleResultBlock('00000000-0000-4000-8000-0000000001b4', kill)]).success).toBe(
      true
    )
    const empty = tiers([])
    expect(empty.success).toBe(false)
    expect(JSON.stringify(empty.error?.issues)).toContain('too_small')
  })
})

describe('repeated paths (ADR 0043, slice 4b)', () => {
  const uuid = (entry: number) => `00000000-0000-4000-8000-0000000004b${entry}`
  const kill = (entry: number) =>
    singleResultBlock(uuid(entry), { id: uuid(entry), effectKind: 'KILL' })
  const effect = (paths: Record<string, unknown>[]) => ({
    id: uuid(0),
    order: 1,
    invocation: {
      triggerCode: 'ACTIVATED',
      activation: { code: 'ACTION', amount: 1 },
      range: { id: 'repeat-range', rangeKind: 'SELF' }
    },
    paths
  })

  it('refuses a fixed path that repeats an earlier one, on the later path, in plain words', () => {
    const parsed = effectDtoSchema.safeParse(
      effect([
        fixedPath(uuid(1), 1, 'ON_USE', kill(2)),
        fixedPath(uuid(3), 2, 'ON_HIT', kill(4)),
        // Its group type differs: nothing reads that on a fixed path, so it is still a repeat.
        fixedPath(uuid(5), 3, 'ON_USE', kill(6), { groupType: 'SEQUENTIAL' })
      ])
    )

    expect(parsed.error?.issues).toEqual([
      expect.objectContaining({
        path: ['paths', 2],
        message:
          'Outcome path 3 repeats outcome path 1: both apply in the same case. Move its results into outcome path 1 and remove it.'
      })
    ])
  })

  it('keeps one path holding the results of both', () => {
    const merged = effect([
      { ...fixedPath(uuid(1), 1, 'ON_USE', kill(2)), results: [kill(2), { ...kill(6), order: 2 }] }
    ])

    expect(effectDtoSchema.safeParse(merged).success).toBe(true)
  })

  it('keeps two fixed paths that differ in a path-level field', () => {
    const parsed = effectDtoSchema.safeParse(
      effect([
        fixedPath(uuid(1), 1, 'ON_USE', kill(2)),
        fixedPath(uuid(5), 2, 'ON_USE', kill(6), { originKind: 'PRIMARY_TARGET' })
      ])
    )

    expect(parsed.success).toBe(true)
  })
})
