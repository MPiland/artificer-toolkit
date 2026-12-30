import { describe, expect, it } from 'vitest'

import { judgeAuthoredEffectAutomation } from '../authoredEffectAutomation.js'
import { parsePublicationDocument } from '../authoredPublicationRead.js'
import { SRD, srdByLabel } from '../testing/dnd5eSrdCharacter.js'
import { storedCompilationOf } from '../testing/storedCompilations.js'
import { SRD_VOCABULARY, testUuid } from '../testing/dnd5eSrdEncounter.js'

type SubjectKind = Parameters<typeof parsePublicationDocument>[0]

const fighter = srdByLabel(SRD.classes, 'Fighter')
const secondWind = srdByLabel(fighter.features ?? [], 'Second Wind')
const actionSurge = srdByLabel(fighter.features ?? [], 'Action Surge')
const secondWindEffect = secondWind.effects![0]!
const actionSurgeEffect = actionSurge.effects![0]!

function judge(subjectKind: SubjectKind, document: unknown) {
  const subject = parsePublicationDocument(subjectKind, document)
  return judgeAuthoredEffectAutomation({
    subject,
    vocabulary: SRD_VOCABULARY,
    compilation: storedCompilationOf(subject)
  })
}

/** The Fighter with some of its Features' Effects replaced. */
function fighterWith(effectsByFeature: Readonly<Record<string, readonly unknown[]>>) {
  return {
    ...fighter,
    features: fighter.features!.map((feature) =>
      feature.label in effectsByFeature
        ? { ...feature, effects: effectsByFeature[feature.label] }
        : feature
    )
  }
}

/** A reaction that names no trigger: the Encounter has nothing to offer it on. */
function asUntriggeredReaction<T extends { invocation: object }>(effect: T) {
  return {
    ...effect,
    invocation: { ...effect.invocation, activation: { code: 'REACTION', amount: 1 } }
  }
}

/** The same value with every outcome list replaced, wherever its paths keep them. */
function withOutcomes(value: unknown, outcomes: readonly unknown[]): unknown {
  if (Array.isArray(value)) return value.map((item) => withOutcomes(item, outcomes))
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      key === 'outcomes' ? outcomes : withOutcomes(item, outcomes)
    ])
  )
}

/** A second copy of an authored node, with identities of its own. */
function copyWithOwnIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(copyWithOwnIds)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      key === 'id' && typeof item === 'string' ? `c0de${item.slice(4)}` : copyWithOwnIds(item)
    ])
  )
}

describe('authored Effect automation verdict', () => {
  it('names a Feature Effect the Encounter refuses by the Feature that holds it', () => {
    expect(judge('CLASS', fighter).unautomatedEffects).not.toContainEqual(
      expect.objectContaining({ effectId: secondWindEffect.id })
    )

    const judged = judge(
      'CLASS',
      fighterWith({ 'Second Wind': [asUntriggeredReaction(secondWindEffect)] })
    )

    expect(judged.failures).toEqual([])
    expect(judged.unautomatedEffects).toContainEqual({
      effectId: secondWindEffect.id,
      label: 'Second Wind'
    })
  })

  it('names each refused Effect of a document, in the document’s order', () => {
    const judged = judge(
      'CLASS',
      fighterWith({
        'Second Wind': [asUntriggeredReaction(secondWindEffect)],
        'Action Surge': [asUntriggeredReaction(actionSurgeEffect)]
      })
    )

    const labels = judged.unautomatedEffects.map((effect) => effect.label)
    expect(labels).toEqual(expect.arrayContaining(['Second Wind', 'Action Surge']))
    expect(labels.indexOf('Second Wind') < labels.indexOf('Action Surge')).toBe(
      fighter.features!.indexOf(secondWind) < fighter.features!.indexOf(actionSurge)
    )
  })

  it('gives no warning for an Effect authored as a GM ruling', () => {
    const ruling = withOutcomes(secondWindEffect, [
      {
        id: testUuid(0x9001),
        effectKind: 'MANUAL_ADJUDICATION',
        label: 'Catch your breath',
        reasonCode: 'PLAYER_DECLARATION',
        instructions: 'The GM rules what the breather restores.'
      }
    ])

    const judged = judge('CLASS', fighterWith({ 'Second Wind': [ruling] }))

    expect(judged.failures).toEqual([])
    expect(judged.unautomatedEffects).not.toContainEqual(
      expect.objectContaining({ effectId: secondWindEffect.id })
    )
  })

  it('warns about every Effect group of a Spell no cast offers, numbered within the Spell', () => {
    const spell = SRD.spells.find(
      (candidate) =>
        (candidate.effects ?? []).length === 1 &&
        judge('SPELL', candidate).unautomatedEffects.length === 0 &&
        candidate.effects![0]!.invocation.kind !== 'PASSIVE' &&
        !(
          'activation' in candidate.effects![0]!.invocation &&
          candidate.effects![0]!.invocation.activation.code === 'REACTION'
        )
    )!
    const [effect] = spell.effects!
    const second = copyWithOwnIds(effect) as typeof effect

    const judged = judge('SPELL', { ...spell, effects: [effect, second] })

    expect(judged.failures).toEqual([])
    expect(judged.unautomatedEffects).toEqual([
      { effectId: effect!.id, label: `${spell.label} (effect 1)` },
      { effectId: second.id, label: `${spell.label} (effect 2)` }
    ])
  })

  it('returns an unexpected compiler failure with its Effect, and does not throw', () => {
    // No rules module is installed for this System, so the compiler has no answer for the Effect.
    const judged = judge('CLASS', { ...fighter, systemId: testUuid(0x9002) })

    expect(judged.unautomatedEffects).toEqual([])
    expect(judged.failures).toContainEqual({
      effectId: secondWindEffect.id,
      error: expect.any(Error)
    })
  })
})
