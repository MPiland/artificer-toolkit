import { equalCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import type { CompiledEffectGroup } from '@artificer-toolkit/shared/compilers'

/**
 * The saving throw the entering behavior of a placed or source zone authors. The action's facts carry
 * it so its DC resolves like any save's.
 */
function zoneEntrySavingThrow(effect: CompiledEffectGroup) {
  // A GM ruling beside the zone (D187a) resolves nothing, so it does not count as another entry.
  const entries = effect.entries.filter(
    (entry) => !('outcome' in entry && entry.outcome.effectKind === 'MANUAL_ADJUDICATION')
  )
  // A cast-time pick between zones (D140) has one entry per option; the action resolves one save,
  // so every option must author the same one.
  const picks = entries.length > 1 && entries.every((entry) => entry.groupKind === 'CHOICE')
  if (entries.length !== 1 && !picks) return undefined
  const saves = entries.map((entry) => {
    const outcome = 'outcome' in entry ? entry.outcome : null
    if (
      outcome?.effectKind !== 'MANIFEST' ||
      outcome.manifestKind !== 'ZONE' ||
      (outcome.attachmentKind !== 'PLACED_SPACE' && outcome.attachmentKind !== 'SOURCE')
    )
      return undefined
    const invocation = outcome.components?.[0]?.behaviors?.[0]?.invocation
    return invocation && 'savingThrow' in invocation ? invocation.savingThrow : undefined
  })
  // Each option authors its own save identity; the save itself is what must agree.
  const [first] = saves
  return first &&
    saves.every((save) => save && equalCanonicalJson({ ...save, id: null }, { ...first, id: null }))
    ? first
    : undefined
}

/**
 * The save an action with no save of its own calls for at a hit or repeats on the target's later
 * turns (Power Word Stun): its DC is the action's to resolve, as a zone's is.
 */
function followUpSaveSavingThrow(effect: CompiledEffectGroup) {
  for (const entry of effect.entries)
    if ('outcome' in entry && entry.outcome.effectKind === 'FOLLOW_UP_SAVE')
      return entry.outcome.savingThrow
  return undefined
}

/**
 * The one saving throw whose DC an action settles when it is used: its own, else the save of the
 * zone it places, else the save its results call for. A save made later (a zone's, a repeat) can
 * read that DC only when it is this save's. The web bundle reads the action facts built from this,
 * so it stays out of the Encounter and System modules.
 */
export function actionSettledSavingThrow(effect: CompiledEffectGroup) {
  return effect.invocation.triggerCode === 'SAVING_THROW'
    ? effect.invocation.savingThrow
    : (zoneEntrySavingThrow(effect) ?? followUpSaveSavingThrow(effect))
}
