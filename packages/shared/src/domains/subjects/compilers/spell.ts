import { EFFECT_INVOCATION_KIND } from '#authored'
import type {
  ActivationAuthored,
  CastingTimeAuthored,
  EffectAuthored,
  SpellAuthored,
  SpellEffectAuthored
} from '#authored'
import {
  ACTIVATION_CODE,
  isLongCastingTime,
  SPELL_ATTRIBUTE,
  type SpellComponent,
  type SpellAttribute
} from '#core'
import { compileEffect, type CompiledEffectGroup } from '#compilers'

export type CompiledSpell = {
  id: string
  label: string
  level: number
  attributes?: SpellAttribute[]
  components?: SpellComponent[]
  materialDescription?: string
  classIds: string[]
  magicSchoolId: string
  effects?: CompiledEffectGroup[]
  castingTime?: CastingTimeAuthored
}

/**
 * The activation a casting effect takes from the spell's casting time (D243). A spell that takes
 * minutes or hours is begun with an action.
 */
export function castingActivation({ unit }: CastingTimeAuthored): ActivationAuthored {
  return { code: isLongCastingTime(unit) ? ACTIVATION_CODE.ACTION : unit, amount: 1 }
}

/** A spell's Effect as it runs: a casting effect holds the activation the casting time gives it. */
function effectAsCast(effect: SpellEffectAuthored, inherited: ActivationAuthored): EffectAuthored {
  return {
    ...effect,
    invocation:
      effect.invocation.kind === EFFECT_INVOCATION_KIND.PASSIVE
        ? effect.invocation
        : { ...effect.invocation, activation: effect.invocation.activation ?? inherited }
  } as EffectAuthored
}

/**
 * A spell's Effects as they run (D243): each casting effect, which states no activation, holds the
 * one the spell's casting time gives it. An Effect that states its own keeps it.
 */
export function spellEffectsAsCast({
  castingTime,
  effects = []
}: Pick<SpellAuthored, 'castingTime' | 'effects'>): EffectAuthored[] {
  const inherited = castingActivation(castingTime)
  return effects.map((effect) => effectAsCast(effect, inherited))
}

/** One Effect of a spell as the spell compiles it: a Concentration spell's Effect requires it. */
export function compileSpellEffect(
  authored: Pick<SpellAuthored, 'attributes' | 'castingTime' | 'effects'>,
  effect: SpellEffectAuthored
): CompiledEffectGroup {
  const concentration = authored.attributes?.includes(SPELL_ATTRIBUTE.CONCENTRATION) ?? false
  return {
    ...compileEffect(
      effectAsCast(effect, castingActivation(authored.castingTime)),
      spellEffectsAsCast(authored)
    ),
    ...(concentration ? { requiresConcentration: true as const } : {})
  }
}

/** The id of every sibling Effect that a repeat offer under `value` names. */
function repeatOfferEffectIds(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(repeatOfferEffectIds)
  if (typeof value !== 'object' || value === null) return []
  const nested = Object.values(value).flatMap(repeatOfferEffectIds)
  return 'kind' in value &&
    value.kind === 'REPEAT_SOURCE_PATH' &&
    'effectId' in value &&
    typeof value.effectId === 'string'
    ? [value.effectId, ...nested]
    : nested
}

/**
 * The ids of the spell's Effects that another Effect's repeat offer re-runs. Such an Effect is not
 * a cast of its own: it lives in the offer and is used on a later turn.
 */
function offeredEffectIds(effects: readonly SpellEffectAuthored[]): Set<string> {
  return new Set(
    effects.flatMap((effect) => repeatOfferEffectIds(effect).filter((id) => id !== effect.id))
  )
}

/**
 * The spell's Effects that state an activation they should not (D243): an activated Effect that no
 * repeat offer names happens as the spell is cast, so the only activation it may state is the one
 * the casting time already gives it.
 */
export function misstatedCastingEffects({
  castingTime,
  effects = []
}: Pick<SpellAuthored, 'castingTime' | 'effects'>): SpellEffectAuthored[] {
  const inherited = castingActivation(castingTime)
  const offered = offeredEffectIds(effects)
  return effects.filter(({ id, invocation }) => {
    if (invocation.kind === EFFECT_INVOCATION_KIND.PASSIVE || offered.has(id)) return false
    const stated = invocation.activation
    return (
      stated !== undefined &&
      (stated.code !== inherited.code || ('amount' in stated && stated.amount !== 1))
    )
  })
}

export function compileSpell(authored: SpellAuthored): CompiledSpell {
  const offered = offeredEffectIds(authored.effects ?? [])
  const castable = (authored.effects ?? [])
    .filter(({ id }) => !offered.has(id))
    .map((effect) => compileSpellEffect(authored, effect))

  return {
    id: authored.id,
    label: authored.label,
    level: authored.level,
    classIds: authored.classIds,
    attributes: authored.attributes,
    components: authored.components,
    materialDescription: authored.materialDescription,
    magicSchoolId: authored.magicSchoolId,
    effects: castable.length ? castable : undefined,
    castingTime: authored.castingTime
  }
}
