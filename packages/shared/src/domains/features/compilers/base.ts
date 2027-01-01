import type {
  FeatureBaseAuthored,
  FeatureRollDefinitionAuthored,
  FeatureWeaponAttackAuthored,
  SpellSlotTableAuthored
} from '#authored'
import {
  type CompiledFeatGrant,
  type CompiledModifierGrant,
  type CompiledProficiencyGrant,
  type CompiledSenseGrant,
  type CompiledSpellGrant,
  type CompiledChargeUse,
  type CompiledEffectGroup,
  compileChargeUse,
  compileEffect,
  compileFeatGrant,
  compileSpellGrant,
  compileSenseGrant,
  compileModifierGrant,
  compileProficiencyGrant
} from '#compilers'
import type { FeatureAttribute } from '#core'

/** A Feature effect; one made with the wielded weapons keeps that (D156). */
export type CompiledFeatureEffectGroup = CompiledEffectGroup & {
  weaponAttack?: FeatureWeaponAttackAuthored
}

export type CompiledFeatureBase = {
  id: string
  label: string
  attributes?: FeatureAttribute[]
  effects?: CompiledFeatureEffectGroup[]
  rollDefinitions?: FeatureRollDefinitionAuthored[]
  charges?: CompiledChargeUse
  feats?: CompiledFeatGrant[]
  modifiers?: CompiledModifierGrant[]
  proficiencies?: CompiledProficiencyGrant[]
  senses?: CompiledSenseGrant[]
  spells?: CompiledSpellGrant[]
  spellSlots?: SpellSlotTableAuthored
  order: number
}

/** What a Feature and an option compile alike; each holds restrictions of its own kind. */
export function compileFeatureBase(
  authored: Omit<FeatureBaseAuthored, 'restrictions'>
): CompiledFeatureBase {
  const charges = authored.charges ? compileChargeUse(authored.charges) : undefined

  const effects = authored.effects?.length
    ? authored.effects.map((effect): CompiledFeatureEffectGroup => ({
        ...compileEffect(effect),
        ...(effect.weaponAttack ? { weaponAttack: effect.weaponAttack } : {})
      }))
    : undefined

  const feats = authored.grants?.feats?.length
    ? authored.grants.feats.map(compileFeatGrant)
    : undefined

  const spells = authored.grants?.spells?.length
    ? authored.grants.spells.map(compileSpellGrant)
    : undefined

  const senses = authored.grants?.senses?.length
    ? authored.grants.senses.map(compileSenseGrant)
    : undefined

  const modifiers = authored.grants?.modifiers?.length
    ? authored.grants.modifiers.map(compileModifierGrant)
    : undefined

  const proficiencies = authored.grants?.proficiencies?.length
    ? authored.grants.proficiencies.map(compileProficiencyGrant)
    : undefined
  return {
    id: authored.id,
    label: authored.label,
    attributes: authored.attributes,
    effects,
    rollDefinitions: authored.rollDefinitions,
    charges,
    feats,
    modifiers,
    proficiencies,
    senses,
    spells,
    ...(authored.grants?.spellSlots ? { spellSlots: authored.grants.spellSlots } : {}),
    order: authored.order
  }
}
