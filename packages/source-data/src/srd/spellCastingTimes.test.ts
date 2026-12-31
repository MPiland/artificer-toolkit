import { readFileSync } from 'node:fs'

import { ACTIVATION_CODE, CASTING_TIME_UNIT_CODE, RANGE_KIND } from '@artificer-toolkit/shared'
import { compileSpell } from '@artificer-toolkit/shared/compilers'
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

/**
 * The casting time as the line prints it: a number of minutes or hours, a reaction with the words
 * that say when it can be taken, a bonus action, or an action. A line offering an action or a
 * longer casting ("1 action or 8 hours") is an action.
 */
const expectedCastingTime = (text: string) => {
  const timed = /^(\d+) (minute|hour)s?\b/.exec(text)
  if (timed)
    return {
      unit: timed[2] === 'hour' ? CASTING_TIME_UNIT_CODE.HOUR : CASTING_TIME_UNIT_CODE.MINUTE,
      amount: Number(timed[1])
    }
  const reaction = /^1 reaction(?:, (.+))?$/.exec(text)
  if (reaction)
    return {
      unit: CASTING_TIME_UNIT_CODE.REACTION,
      ...(reaction[1] ? { reactionText: reaction[1] } : {})
    }
  return {
    unit: /^1 bonus action$/.test(text)
      ? CASTING_TIME_UNIT_CODE.BONUS_ACTION
      : CASTING_TIME_UNIT_CODE.ACTION
  }
}

/** What casting costs on the turn: the stated action, bonus action or reaction; a longer casting is an action. */
const ACTIVATION_BY_CASTING_TIME_UNIT = {
  [CASTING_TIME_UNIT_CODE.ACTION]: ACTIVATION_CODE.ACTION,
  [CASTING_TIME_UNIT_CODE.BONUS_ACTION]: ACTIVATION_CODE.BONUS_ACTION,
  [CASTING_TIME_UNIT_CODE.REACTION]: ACTIVATION_CODE.REACTION,
  [CASTING_TIME_UNIT_CODE.MINUTE]: ACTIVATION_CODE.ACTION,
  [CASTING_TIME_UNIT_CODE.HOUR]: ACTIVATION_CODE.ACTION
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

  // Only the casting effects: a later effect (the attack a conjured blade makes) costs its own action.
  it.each(srdSpells)('$label costs its stated casting time to cast', (spell) => {
    for (const { invocation } of compileSpell(spell).effects ?? []) {
      if (invocation.kind !== 'ACTION') continue
      expect(invocation.activation).toEqual({
        code: ACTIVATION_BY_CASTING_TIME_UNIT[spell.castingTime.unit],
        amount: 1
      })
    }
  })

  // A casting effect inherits the spell's casting time (D243); only an effect used later states its own.
  it.each(srdSpells)('$label states an activation only on an effect used later', (spell) => {
    const castingEffectIds = new Set(compileSpell(spell).effects?.map(({ id }) => id))
    for (const { id, invocation } of spell.effects ?? []) {
      if (invocation.kind !== 'ACTION') continue
      expect(invocation.activation === undefined, `effect ${id}`).toBe(castingEffectIds.has(id))
    }
  })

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
})
