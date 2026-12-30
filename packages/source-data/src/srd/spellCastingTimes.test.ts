import { readFileSync } from 'node:fs'

import { ACTIVATION_CODE, CASTING_TIME_UNIT_CODE, RANGE_KIND } from '@artificer-toolkit/shared'
import { describe, expect, it } from 'vitest'

import { srdSpells } from './spells/index.js'

const lines = readFileSync(new URL('./SRD_CC_v5.1.txt', import.meta.url), 'utf8').split(/\r?\n/)

/**
 * One entry per spell: the name line, then the level/school line, then the Casting Time line. The
 * Range follows on the same line or the next; a spell whose Range line the text extraction broke
 * has none here.
 */
const srdCastingTimeLines = lines.flatMap((line, index) => {
  const match = /^Casting Time: (.+?)(?: Range: (.+?)(?: Components?:.*)?)?$/.exec(line)
  const levelLine = lines[index - 1] ?? ''
  if (!match || !/-level |cantrip/.test(levelLine)) return []
  const range = match[2] ?? /^Range: (.+)$/.exec(lines[index + 1] ?? '')?.[1]
  return [{ name: lines[index - 2] ?? '', text: match[1] ?? '', range }]
})

/** Actions, bonus actions and reactions are authored as one round; longer times keep their unit. */
const expectedCastingTime = (text: string) => {
  const timed = /^(\d+) (minute|hour)s?\b/.exec(text)
  return timed
    ? {
        unit: timed[2] === 'hour' ? CASTING_TIME_UNIT_CODE.HOUR : CASTING_TIME_UNIT_CODE.MINUTE,
        amount: Number(timed[1])
      }
    : { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 }
}

/** What casting costs on the turn: a bonus action or a reaction when the line says so, else an action. */
const expectedActivation = (text: string) =>
  /\bbonus action\b/.test(text)
    ? ACTIVATION_CODE.BONUS_ACTION
    : /\breaction\b/.test(text)
      ? ACTIVATION_CODE.REACTION
      : ACTIVATION_CODE.ACTION

/** Spells whose casting effect cannot yet cost what the SRD prints, each with its reason. */
const ACTIVATION_EXCEPTIONS: Record<string, string> = {
  'Hellish Rebuke':
    'Prints a reaction to being damaged by a creature seen within 60 feet. No reaction trigger answers damage from any source: DAMAGE_TAKEN names damage types and answers only an attack hit, and ATTACK_RESOLVED_ON_SELF answers only attacks.'
}

/** Spells printed with a Range of Self whose caster-only casting effect keeps a distance, each with its reason. */
const SELF_RANGE_EXCEPTIONS: Record<string, string> = {
  'Misty Step':
    'Prints "teleport up to 30 feet": a teleport of its own user is bounded by the range of its action.'
}

const srdSelfRangeLines = srdCastingTimeLines.filter(({ range }) => /^Self\b/.test(range ?? ''))

const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')

/** The range of a spell's casting effect when that effect is an action on its caster alone. */
const casterOnlyRange = (name: string) => {
  const [casting] =
    srdSpells.find((candidate) => normalize(candidate.label) === normalize(name))?.effects ?? []
  if (casting?.invocation.kind !== 'ACTION') return undefined
  const selection = casting.invocation.targeting?.selectionKind
  return selection === undefined || selection === 'SELF'
    ? casting.invocation.range?.rangeKind
    : undefined
}

describe('SRD spell casting times', () => {
  it('reads one Casting Time line per authored spell', () => {
    expect(srdCastingTimeLines).toHaveLength(srdSpells.length)
  })

  it.each(srdCastingTimeLines)('$name matches the SRD line "$text"', ({ name, text }) => {
    const spell = srdSpells.find((candidate) => normalize(candidate.label) === normalize(name))
    expect(spell, `no authored spell for SRD spell ${name}`).toBeDefined()
    expect(spell?.castingTime).toEqual(expectedCastingTime(text))
  })

  // Only the casting effect: a later effect (the attack a conjured blade makes) costs its own action.
  it.each(srdCastingTimeLines.filter(({ name }) => !(name in ACTIVATION_EXCEPTIONS)))(
    '$name costs what the SRD line "$text" says to cast',
    ({ name, text }) => {
      const [casting] =
        srdSpells.find((candidate) => normalize(candidate.label) === normalize(name))?.effects ?? []
      if (casting?.invocation.kind !== 'ACTION') return
      expect(casting.invocation.activation?.code).toBe(expectedActivation(text))
    }
  )

  it('reads the printed Range of the spells cast on their caster', () => {
    expect(srdSelfRangeLines.length).toBeGreaterThan(50)
    expect(srdSelfRangeLines.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['Locate Creature', 'Locate Object', 'Misty Step'])
    )
  })

  // A distance on an effect that targets only its caster bounds nothing the text prints.
  it.each(srdSelfRangeLines.filter(({ name }) => !(name in SELF_RANGE_EXCEPTIONS)))(
    '$name, printed with a Range of Self, acts on its caster from a Self range',
    ({ name }) => {
      expect(casterOnlyRange(name) ?? RANGE_KIND.SELF).toBe(RANGE_KIND.SELF)
    }
  )

  it.each(Object.keys(SELF_RANGE_EXCEPTIONS))('%s is still a Self range exception', (name) => {
    expect(srdSelfRangeLines.map((entry) => entry.name)).toContain(name)
    expect(casterOnlyRange(name)).not.toBe(RANGE_KIND.SELF)
    expect(casterOnlyRange(name)).toBeDefined()
  })

  it.each(Object.keys(ACTIVATION_EXCEPTIONS))('%s is still an exception', (name) => {
    const line = srdCastingTimeLines.find((entry) => entry.name === name)
    const [casting] = srdSpells.find((spell) => spell.label === name)?.effects ?? []
    if (!line || casting?.invocation.kind !== 'ACTION')
      throw new Error(`${name} has no casting action.`)
    expect(casting.invocation.activation?.code).not.toBe(expectedActivation(line.text))
  })
})
