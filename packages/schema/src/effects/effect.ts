import type {
  EffectAuthored,
  EffectInvocationAuthored,
  EquipmentEffectAuthored,
  FeatureEffectAuthored,
  SpellEffectAuthored
} from '@artificer-toolkit/shared/authored'
import { repeatedFixedPaths, resolvePathResults } from '@artificer-toolkit/shared/compilers'
import {
  NODE_SUBJECT_OPTIONS,
  PREDICATE_OPTIONS,
  SAVE_TARGET_PREDICATE_CODES,
  WEAPON_ATTACK_TRIGGER_CODES
} from '@artificer-toolkit/shared/core'
import { parseRollExpression } from '@artificer-toolkit/shared/rolls'
import { z, lazySchema, lazySchemaParts } from '../zod.js'

import { manifestBehaviorPathDtoSchema, pathDtoSchema } from './path.js'
import {
  activationCodeSchema,
  equipmentGripSchema,
  equipmentPropertyCodeSchema,
  invocationKindSchema,
  triggerCodeSchema
} from '../shared/enums.js'
import { activationDtoSchema } from './activation.js'
import { facetDtoSchema } from '../shared/facet.js'
import { checkDtoSchema } from './check.js'
import { checkConditionEndTriggers } from './condition.js'
import { failedByRowIssues } from './followUpSave.js'
import { rangeDtoSchema } from '../shared/range.js'
import { savingThrowDtoSchema } from '../shared/savingThrow.js'
import { shapeDtoSchema } from '../shared/shape.js'
import { postgresUuidSchema } from '../shared/postgresUuid.js'
import { damageTypeFilterDtoSchema, reactionTriggerBindingDtoSchema } from '../shared/reaction.js'
import { targetingDtoSchema } from './targeting.js'
import {
  authoredIdentifierSchema,
  authoredLengthSchema,
  authoredNestedCollectionSchema
} from '../shared/authoredLimits.js'

export { activationDtoSchema }

const reactionActivationDtoSchema = lazySchema(() =>
  z.object({
    code: z.literal(activationCodeSchema._zod.def.entries.REACTION),
    amount: z.number()
  })
)

const resourceUseDtoShape = lazySchemaParts(() => ({
  chargeId: authoredIdentifierSchema,
  cost: z.number().check(z.int()).check(z.positive())
}))

const resourceUseDtoSchema = lazySchema(() => z.object(resourceUseDtoShape()))

export const castModifierParameterDtoSchema = lazySchema(() =>
  z.discriminatedUnion('parameter', [
    z.strictObject({
      parameter: z.literal('RANGE'),
      multiplier: z.number().check(z.int()).check(z.gte(2)),
      touchDistance: authoredLengthSchema
    }),
    z.strictObject({ parameter: z.literal('ACTIVATION'), activation: z.literal('BONUS_ACTION') }),
    z.strictObject({
      parameter: z.literal('DURATION'),
      multiplier: z.number().check(z.int()).check(z.gte(2)),
      minimumMinutes: z.number().check(z.int()).check(z.gte(1)),
      maximumHours: z.number().check(z.int()).check(z.gte(1))
    })
  ])
)

const castModifierCountShape = () => ({
  base: z.number().check(z.int()).check(z.gte(0)),
  abilityDefinitionId: z.optional(authoredIdentifierSchema),
  minimum: z.optional(z.number().check(z.int()).check(z.gte(0)))
})

const castModifierDtoSchema = lazySchema(() =>
  z
    .object({
      ...resourceUseDtoShape(),
      parameters: z.optional(z.array(castModifierParameterDtoSchema).check(z.maxLength(8))),
      perSpellLevel: z.optional(z.boolean()),
      targets: z.optional(
        z.object({
          outcome: z.enum(['SAVE_AUTO_SUCCESS', 'SAVE_DISADVANTAGE', 'EXTRA_TARGET']),
          ...castModifierCountShape()
        })
      ),
      damageRerolls: z.optional(z.object(castModifierCountShape()))
    })
    .check(
      z.refine((value) => !value.damageRerolls || (!value.parameters?.length && !value.targets), {
        message: 'A damage reroll is paid after the damage roll, so it changes nothing at cast.',
        path: ['damageRerolls']
      })
    )
)

const optionalOnHitDtoSchema = lazySchema(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('FREE') }),
    z.object({ kind: z.literal('SPELL_SLOT') }),
    z.object({ kind: z.literal('RESOURCE_POOL'), ...resourceUseDtoShape() })
  ])
)

const sparesCreaturesDtoSchema = lazySchema(() =>
  z.object({
    base: z.number().check(z.int()).check(z.gte(0)),
    plusSpellLevel: z.optional(z.boolean()),
    magicSchoolIds: z.optional(z.array(authoredIdentifierSchema))
  })
)

const actionInvocationShape = lazySchemaParts(() => ({
  kind: z.optional(z.literal(invocationKindSchema._zod.def.entries.ACTION)),
  range: rangeDtoSchema,
  shape: z.optional(shapeDtoSchema),
  targeting: z.optional(targetingDtoSchema),
  resourceUse: z.optional(resourceUseDtoSchema),
  optionalOnHit: z.optional(z.never()),
  castModifier: z.optional(z.never()),
  sparesCreatures: z.optional(z.never()),
  ridesFeatureId: z.optional(z.never()),
  ridesSpellIds: z.optional(z.never())
}))

const nonSavingThrowTriggerDtoSchema = lazySchema(() =>
  z.enum([
    triggerCodeSchema._zod.def.entries.ACTIVATED,
    triggerCodeSchema._zod.def.entries.MELEE_WEAPON_ATTACK,
    triggerCodeSchema._zod.def.entries.RANGED_WEAPON_ATTACK,
    triggerCodeSchema._zod.def.entries.UNARMED_ATTACK,
    triggerCodeSchema._zod.def.entries.MELEE_SPELL_ATTACK,
    triggerCodeSchema._zod.def.entries.RANGED_SPELL_ATTACK,
    triggerCodeSchema._zod.def.entries.INCOMING_SAVING_THROW,
    triggerCodeSchema._zod.def.entries.ENTER_AREA
  ])
)

/**
 * The invocation union over the schemas of an action's `activation`: one for an action that names
 * no reaction trigger and one for an action that does.
 */
const createInvocationDtoSchema = <
  TActivation extends z.ZodMiniType,
  TReactionActivation extends z.ZodMiniType
>(
  activation: TActivation,
  reactionActivation: TReactionActivation
) =>
  z.union([
    z.object({
      kind: z.literal(invocationKindSchema._zod.def.entries.PASSIVE),
      triggerCode: z.enum([
        triggerCodeSchema._zod.def.entries.SAVING_THROW,
        triggerCodeSchema._zod.def.entries.HP_ZERO
      ]),
      savingThrow: savingThrowDtoSchema,
      range: rangeDtoSchema,
      shape: z.optional(shapeDtoSchema),
      targeting: z.optional(targetingDtoSchema),
      resourceUse: z.optional(z.never()),
      reactionTrigger: z.optional(z.never()),
      optionalOnHit: z.optional(z.never()),
      castModifier: z.optional(z.never()),
      sparesCreatures: z.optional(z.never()),
      ridesFeatureId: z.optional(z.never()),
      ridesSpellIds: z.optional(z.never())
    }),
    z.object({
      kind: z.literal(invocationKindSchema._zod.def.entries.PASSIVE),
      triggerCode: z.enum([
        triggerCodeSchema._zod.def.entries.ACTIVATED,
        triggerCodeSchema._zod.def.entries.MELEE_WEAPON_ATTACK,
        triggerCodeSchema._zod.def.entries.RANGED_WEAPON_ATTACK,
        triggerCodeSchema._zod.def.entries.UNARMED_ATTACK,
        triggerCodeSchema._zod.def.entries.MELEE_SPELL_ATTACK,
        triggerCodeSchema._zod.def.entries.RANGED_SPELL_ATTACK,
        triggerCodeSchema._zod.def.entries.INCOMING_SAVING_THROW,
        triggerCodeSchema._zod.def.entries.ENTER_AREA,
        triggerCodeSchema._zod.def.entries.INCOMING_WEAPON_HIT,
        triggerCodeSchema._zod.def.entries.ROLL_INITIATIVE,
        triggerCodeSchema._zod.def.entries.START_OF_TURN
      ]),
      range: rangeDtoSchema,
      shape: z.optional(shapeDtoSchema),
      targeting: z.optional(targetingDtoSchema),
      resourceUse: z.optional(z.never()),
      reactionTrigger: z.optional(z.never()),
      optionalOnHit: z.optional(optionalOnHitDtoSchema),
      castModifier: z.optional(castModifierDtoSchema),
      sparesCreatures: z.optional(sparesCreaturesDtoSchema),
      ridesFeatureId: z.optional(authoredIdentifierSchema),
      ridesSpellIds: z.optional(z.array(authoredIdentifierSchema))
    }),
    z.object({
      kind: z.literal(invocationKindSchema._zod.def.entries.PASSIVE),
      triggerCode: z.literal(triggerCodeSchema._zod.def.entries.INCOMING_DAMAGE),
      damageTypeIds: damageTypeFilterDtoSchema,
      range: rangeDtoSchema,
      shape: z.optional(shapeDtoSchema),
      targeting: z.optional(targetingDtoSchema),
      resourceUse: z.optional(z.never()),
      reactionTrigger: z.optional(z.never()),
      optionalOnHit: z.optional(z.never()),
      castModifier: z.optional(z.never()),
      sparesCreatures: z.optional(z.never()),
      ridesFeatureId: z.optional(z.never()),
      ridesSpellIds: z.optional(z.never())
    }),
    z.object({
      ...actionInvocationShape(),
      triggerCode: z.literal(triggerCodeSchema._zod.def.entries.SAVING_THROW),
      savingThrow: savingThrowDtoSchema,
      activation,
      reactionTrigger: z.optional(z.never())
    }),
    z.object({
      ...actionInvocationShape(),
      triggerCode: z.literal(triggerCodeSchema._zod.def.entries.SAVING_THROW),
      savingThrow: savingThrowDtoSchema,
      activation: reactionActivation,
      reactionTrigger: reactionTriggerBindingDtoSchema
    }),
    z.object({
      ...actionInvocationShape(),
      triggerCode: z.literal(triggerCodeSchema._zod.def.entries.CHECK),
      check: checkDtoSchema,
      activation,
      reactionTrigger: z.optional(z.never())
    }),
    z.object({
      ...actionInvocationShape(),
      triggerCode: nonSavingThrowTriggerDtoSchema,
      activation,
      reactionTrigger: z.optional(z.never())
    }),
    z.object({
      ...actionInvocationShape(),
      triggerCode: nonSavingThrowTriggerDtoSchema,
      activation: reactionActivation,
      reactionTrigger: reactionTriggerBindingDtoSchema
    })
  ])
export const invocationDtoSchema: z.ZodMiniType<EffectInvocationAuthored> = lazySchema(() =>
  createInvocationDtoSchema(activationDtoSchema, reactionActivationDtoSchema)
)

/** A spell Effect's invocation: an action may leave `activation` blank to inherit it (D243). */
const spellInvocationDtoSchema: z.ZodMiniType<SpellEffectAuthored['invocation']> = lazySchema(() =>
  createInvocationDtoSchema(
    z.optional(activationDtoSchema),
    z.optional(reactionActivationDtoSchema)
  )
)

const createEffectDtoSchema = <TPathSchema extends z.ZodMiniType>(pathSchema: TPathSchema) =>
  z.object({
    id: postgresUuidSchema,
    order: z.number().check(z.int()),
    invocation: invocationDtoSchema,
    paths: authoredNestedCollectionSchema(pathSchema).check(z.minLength(1))
  })

function countWeaponDamageTypeChoices(value: unknown): number {
  if (Array.isArray(value))
    return value.reduce((sum: number, item) => sum + countWeaponDamageTypeChoices(item), 0)
  if (typeof value !== 'object' || value === null) return 0
  return Object.entries(value).reduce(
    (sum, [key, item]) =>
      sum +
      (key === 'usesTriggeringWeaponDamageType' && item === true
        ? 1
        : countWeaponDamageTypeChoices(item)),
    0
  )
}

/**
 * Taking the triggering weapon's damage type means something only for an on-hit rider: damage a
 * passive Effect's fixed `ON_HIT` path owes to the attack it rides on (D119). Anywhere else there
 * is no weapon to take the type from.
 */
function checkWeaponDamageTypeChoices(
  effect: Pick<SpellEffectAuthored, 'invocation' | 'paths'>,
  context: z.core.$RefinementCtx
) {
  const riderChoices =
    effect.invocation.kind !== invocationKindSchema._zod.def.entries.PASSIVE
      ? 0
      : effect.paths.reduce(
          (sum, path) =>
            path.pathCode !== 'ON_HIT' || path.selectionKind !== 'FIXED'
              ? sum
              : sum +
                path.results
                  .flatMap(({ outcomes }) => outcomes)
                  .filter(
                    (outcome) =>
                      outcome.effectKind === 'DAMAGE' &&
                      outcome.usesTriggeringWeaponDamageType === true
                  ).length,
          0
        )
  if (countWeaponDamageTypeChoices(effect.paths) !== riderChoices)
    context.addIssue({
      code: 'custom',
      path: ['paths'],
      message:
        "Only an on-hit rider (damage on a passive Effect's fixed ON_HIT path) can use the triggering weapon's damage type."
    })
}

/**
 * Path restrictions and usage limits gate the damage an attack's hit or critical owes (D119); the
 * roll mode and the turn they read exist only for that attack, so no other path can carry one. An
 * activated action's ON_USE path may carry restrictions too: the holder conditions its user must
 * meet to take it (Frenzy only while raging). A saving throw's result path may carry restrictions
 * that check only the creature making the save ("an undead that fails also..."), which is all a
 * save knows of the attack's circumstances (RULES-7).
 */
function checkPathRestrictions(
  effect: Pick<SpellEffectAuthored, 'invocation' | 'paths'>,
  context: z.core.$RefinementCtx
) {
  const activated =
    effect.invocation.kind === 'ACTION' && effect.invocation.triggerCode === 'ACTIVATED'
  effect.paths.forEach((path, index) => {
    if (path.pathCode === 'ON_HIT' || path.pathCode === 'ON_CRIT') return
    if (path.pathCode === 'ON_SAVE_FAIL' || path.pathCode === 'ON_SAVE_SUCCESS') {
      // Each one the save cannot check is named where it sits, so an author can find it.
      path.restrictions?.groups.forEach((group, groupIndex) =>
        group.contexts.forEach((facetContext, contextIndex) => {
          const at = [
            'paths',
            index,
            'restrictions',
            'groups',
            groupIndex,
            'contexts',
            contextIndex
          ]
          const refuse = (issuePath: (string | number)[], label: string | undefined) =>
            context.addIssue({
              code: 'custom',
              path: issuePath,
              message: `A save result can check only its target's creature type, size or hit points. It cannot check ${label ?? 'this'}.`
            })
          if (facetContext.subject !== 'CREATURE') {
            refuse(
              at,
              NODE_SUBJECT_OPTIONS.find((option) => option.code === facetContext.subject)?.label
            )
            return
          }
          facetContext.conditions?.forEach((condition, conditionIndex) => {
            if (condition.kind !== 'PREDICATE')
              refuse([...at, 'conditions', conditionIndex], 'a relation')
            else if (!SAVE_TARGET_PREDICATE_CODES.includes(condition.predicateCode))
              refuse(
                [...at, 'conditions', conditionIndex],
                PREDICATE_OPTIONS.find((option) => option.code === condition.predicateCode)?.label
              )
          })
        })
      )
    } else if (path.restrictions && !(activated && path.pathCode === 'ON_USE'))
      context.addIssue({
        code: 'custom',
        path: ['paths', index, 'restrictions'],
        message:
          "Only an ON_HIT or ON_CRIT path, an activated action's ON_USE path, or a save result path that checks its target's creature type, size or hit points can carry restrictions."
      })
    if (path.usage)
      context.addIssue({
        code: 'custom',
        path: ['paths', index, 'usage'],
        message: 'Only an ON_HIT or ON_CRIT path can carry a usage limit.'
      })
  })
}

/**
 * Checks each resolved result of a path, whose blocks apply together (ADR 0043). Failed-by rows read
 * the margin of the saving throw the Effect itself makes, so only its ON_SAVE_FAIL path has them (a
 * follow-up save carries its own rider); a row for a failure by 1 covers every failed save, and no
 * two rows start at the same margin. A reduced-to-0 gate follows damage dealt by the same result.
 */
function checkResolvedResults(
  effect: Pick<SpellEffectAuthored, 'invocation' | 'paths'>,
  context: z.core.$RefinementCtx
) {
  effect.paths.forEach((path, index) => {
    if (path.selectionKind === 'FAILED_BY_TIERS') {
      if (path.pathCode !== 'ON_SAVE_FAIL' || effect.invocation.triggerCode !== 'SAVING_THROW')
        context.addIssue({
          code: 'custom',
          path: ['paths', index, 'selectionKind'],
          message:
            'Only the On Save Failure path of a saving throw can pick its result by Failed By.'
        })
      for (const { row, message } of failedByRowIssues(path.results))
        context.addIssue({
          code: 'custom',
          path: ['paths', index, 'results', ...(row === undefined ? [] : [row, 'failedBy'])],
          message
        })
    }
    for (const { resultBlocks } of resolvePathResults(path)) {
      for (const { outcomes } of resultBlocks)
        checkConditionEndTriggers(outcomes, false, context, ['paths', index])
      const damageOutcomeIds = new Set(
        resultBlocks.flatMap(({ outcomes }) =>
          outcomes.flatMap((outcome) => (outcome.effectKind === 'DAMAGE' ? [outcome.id] : []))
        )
      )
      if (
        resultBlocks.some(
          ({ gate }) =>
            gate?.kind === 'REDUCED_TO_ZERO_BY' && !damageOutcomeIds.has(gate.damageOutcomeId)
        )
      )
        context.addIssue({
          code: 'custom',
          path: ['paths', index],
          message: 'A reduced-to-0 gate names a damage outcome of the same result.'
        })
    }
  })
}

/**
 * Two fixed paths equal in every path-level field are one path written twice (ADR 0043), so their
 * results belong together in one. The issue sits on the later path, where the author merges it.
 */
function checkRepeatedPaths(effect: Pick<EffectAuthored, 'paths'>, context: z.core.$RefinementCtx) {
  for (const [first = 0, ...rest] of repeatedFixedPaths(effect.paths))
    for (const index of rest)
      context.addIssue({
        code: 'custom',
        path: ['paths', index],
        message: `Outcome path ${index + 1} repeats outcome path ${first + 1}: both apply in the same case. Move its results into outcome path ${first + 1} and remove it.`
      })
}

/** The lowest and highest totals of a roll table's dice, or null when they are not one plain term. */
function rollTableBounds(dieConfig: string): [number, number] | null {
  let parsed: ReturnType<typeof parseRollExpression>
  try {
    parsed = parseRollExpression(dieConfig)
  } catch {
    return null
  }
  const [term] = parsed.terms
  if (
    !term ||
    parsed.terms.length !== 1 ||
    parsed.modifier !== 0 ||
    parsed.transform.kind !== 'NONE' ||
    term.modifier !== 0 ||
    term.reroll ||
    term.selection
  )
    return null
  return [term.count, term.count * term.die]
}

/**
 * Every total a roll table's dice can roll selects exactly one row, so an executed roll never lands
 * outside the table (ATTACK-16.T1a).
 */
function checkRollTableCoverage(
  effect: Pick<EffectAuthored, 'paths'>,
  context: z.core.$RefinementCtx
) {
  effect.paths.forEach((path, index) => {
    if (path.selectionKind !== 'ROLL_TABLE') return
    const bounds = rollTableBounds(path.dieConfig)
    if (!bounds) {
      context.addIssue({
        code: 'custom',
        path: ['paths', index, 'dieConfig'],
        message: 'A roll table rolls one plain dice term, such as 1d10 or 2d6.'
      })
      return
    }
    const ranges = path.results.map(({ rollRange, rollValue }) =>
      path.rollTableKind === 'RANGE'
        ? rollRange
        : rollValue === undefined
          ? undefined
          : [rollValue, rollValue]
    )
    const issue = (message: string) =>
      context.addIssue({ code: 'custom', path: ['paths', index, 'results'], message })
    const wholeRanges = ranges.filter(
      (range): range is [number, number] =>
        range !== undefined &&
        Number.isInteger(range[0]) &&
        Number.isInteger(range[1]) &&
        range[0] <= range[1]
    )
    if (wholeRanges.length !== ranges.length)
      return issue('Roll-table row ranges must run from low to high in whole numbers.')
    const [lowest, highest] = bounds
    const coverage = `Roll-table rows must cover every roll of ${path.dieConfig} exactly once`
    const outside = wholeRanges.flat().find((value) => value < lowest || value > highest)
    if (outside !== undefined)
      return issue(`${coverage}: ${outside} is outside ${lowest}–${highest}.`)
    for (let roll = lowest; roll <= highest; roll += 1) {
      const rows = wholeRanges.filter(([low, high]) => low <= roll && roll <= high).length
      if (rows === 0) return issue(`${coverage}: no row covers ${roll}.`)
      if (rows > 1) return issue(`${coverage}: more than one row covers ${roll}.`)
    }
  })
}

/** The checks every Effect with the shared result paths passes, whoever states its activation. */
const checkedEffectDtoSchema = <TEffect extends Pick<SpellEffectAuthored, 'invocation' | 'paths'>>(
  schema: z.ZodMiniType<TEffect>
) =>
  schema.check(
    z.superRefine(checkWeaponDamageTypeChoices),
    z.superRefine(checkPathRestrictions),
    z.superRefine(checkResolvedResults),
    z.superRefine(checkRepeatedPaths),
    z.superRefine(checkRollTableCoverage)
  )

export const effectDtoSchema = lazySchema(() =>
  checkedEffectDtoSchema(createEffectDtoSchema(pathDtoSchema) as z.ZodMiniType<EffectAuthored>)
)

export const spellEffectDtoSchema = lazySchema(() =>
  checkedEffectDtoSchema(
    z.extend(createEffectDtoSchema(pathDtoSchema), {
      invocation: spellInvocationDtoSchema
    }) as z.ZodMiniType<SpellEffectAuthored>
  )
)

// Literal codes, checked against the trigger enum, so module load does not build the enum schema.
const weaponAttackTriggerCodes: readonly string[] = WEAPON_ATTACK_TRIGGER_CODES

/** Triggers resolved by an attack roll, so the Feature or option invoking one defines its ATTACK roll. */
export const ATTACK_TRIGGER_CODES: ReadonlySet<string> = new Set([
  ...weaponAttackTriggerCodes,
  ...(['UNARMED_ATTACK', 'MELEE_SPELL_ATTACK', 'RANGED_SPELL_ATTACK'] satisfies z.infer<
    typeof triggerCodeSchema
  >[])
])

function isActionOf(
  triggerCodes: readonly string[],
  effect: { invocation: EffectInvocationAuthored }
) {
  return (
    effect.invocation.kind !== invocationKindSchema._zod.def.entries.PASSIVE &&
    triggerCodes.includes(effect.invocation.triggerCode)
  )
}

function isWeaponAttack(effect: { invocation: EffectInvocationAuthored }) {
  return isActionOf(weaponAttackTriggerCodes, effect)
}

/** An unarmed strike is made with no weapon, but a System reaction may still pair with it (D231). */
const pairedAttackTriggerCodes: readonly string[] = [...weaponAttackTriggerCodes, 'UNARMED_ATTACK']

/** What an action casts: the level it is cast at, which Counterspell's higher-level check reads (D136). */
const featureSpellCastDtoSchema = lazySchema(() =>
  z.object({ castLevel: z.number().check(z.int()).check(z.gte(1)).check(z.lte(9)) })
)

/**
 * An action that casts one of the spells its holder is granted, chosen at the table (D156,
 * SPELLS-33.T6c): a cantrip, or a levelled spell cast from a slot as normal.
 */
const featureGrantedSpellCastDtoSchema = lazySchema(() =>
  z.object({ spellKind: z.enum(['CANTRIP', 'LEVELED']) })
)

/** An attack made with each wielded weapon that has these properties (D156). */
const featureWeaponAttackDtoSchema = lazySchema(() =>
  z.object({
    requiredPropertyCodes: z.optional(z.array(equipmentPropertyCodeSchema).check(z.maxLength(20)))
  })
)

/**
 * Feature effects name a grip only for a versatile weapon attack, which authors one effect per grip
 * so each grip is its own action (D57 ruling 1). A weapon attack made with the wielded weapons
 * takes each weapon's own grip and outcomes, so it names no grip and its own paths are optional.
 */
export const featureEffectDtoSchema = lazySchema(() =>
  (
    z
      .extend(createEffectDtoSchema(pathDtoSchema), {
        paths: authoredNestedCollectionSchema(pathDtoSchema),
        grip: z.optional(equipmentGripSchema),
        spellCast: z.optional(featureSpellCastDtoSchema),
        grantedSpellCast: z.optional(featureGrantedSpellCastDtoSchema),
        weaponAttack: z.optional(featureWeaponAttackDtoSchema)
      })
      .check(
        z.superRefine((effect, context) => {
          if (
            effect.paths.length === 0 &&
            effect.weaponAttack === undefined &&
            effect.grantedSpellCast === undefined
          )
            context.addIssue({
              code: 'custom',
              path: ['paths'],
              message: 'An effect needs at least one outcome path.'
            })
          if (effect.grip !== undefined && !isWeaponAttack(effect))
            context.addIssue({
              code: 'custom',
              path: ['grip'],
              message: 'Only weapon attack effects have a grip.'
            })
          if (
            effect.spellCast !== undefined &&
            effect.invocation.kind === invocationKindSchema._zod.def.entries.PASSIVE
          )
            context.addIssue({
              code: 'custom',
              path: ['spellCast'],
              message: 'Only an action can cast a spell.'
            })
          if (
            effect.grantedSpellCast !== undefined &&
            effect.invocation.kind === invocationKindSchema._zod.def.entries.PASSIVE
          )
            context.addIssue({
              code: 'custom',
              path: ['grantedSpellCast'],
              message: 'Only an action can cast a granted spell.'
            })
          if (effect.grantedSpellCast !== undefined && effect.spellCast !== undefined)
            context.addIssue({
              code: 'custom',
              path: ['spellCast'],
              message: 'A granted spell names its own level when cast, so the action names none.'
            })
          if (effect.weaponAttack !== undefined && !isActionOf(pairedAttackTriggerCodes, effect))
            context.addIssue({
              code: 'custom',
              path: ['weaponAttack'],
              message: 'Only a weapon attack action attacks with the wielded weapons.'
            })
          if (effect.weaponAttack !== undefined && effect.grip !== undefined)
            context.addIssue({
              code: 'custom',
              path: ['grip'],
              message: "An attack with the wielded weapons uses each weapon's own grip."
            })
        })
      ) as z.ZodMiniType<FeatureEffectAuthored>
  ).check(
    z.superRefine(checkWeaponDamageTypeChoices),
    z.superRefine(checkPathRestrictions),
    z.superRefine(checkResolvedResults),
    z.superRefine(checkRepeatedPaths),
    z.superRefine(checkRollTableCoverage)
  )
)

/** Equipment effects name a grip exactly when they are weapon attacks, never on passive effects. */
export const equipmentEffectDtoSchema = lazySchema(() =>
  (
    z
      .extend(createEffectDtoSchema(pathDtoSchema), {
        grip: z.nullable(equipmentGripSchema),
        requirements: z.optional(facetDtoSchema)
      })
      .check(
        z.superRefine((effect, context) => {
          const weaponAttack = isWeaponAttack(effect)
          if ((effect.grip !== null) !== weaponAttack)
            context.addIssue({
              code: 'custom',
              path: ['grip'],
              message:
                effect.grip === null
                  ? 'A weapon attack effect requires a grip.'
                  : 'Only weapon attack effects have a grip.'
            })
        })
      ) as z.ZodMiniType<EquipmentEffectAuthored>
  ).check(
    z.superRefine(checkWeaponDamageTypeChoices),
    z.superRefine(checkPathRestrictions),
    z.superRefine(checkResolvedResults),
    z.superRefine(checkRepeatedPaths),
    z.superRefine(checkRollTableCoverage)
  )
)

export const manifestNestedBehaviorDtoSchema = lazySchema(() =>
  createEffectDtoSchema(manifestBehaviorPathDtoSchema)
)

export type EffectDto = z.infer<typeof effectDtoSchema>
