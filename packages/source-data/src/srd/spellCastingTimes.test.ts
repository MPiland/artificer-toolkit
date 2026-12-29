import { readFileSync } from 'node:fs'

import { ACTIVATION_CODE, CASTING_TIME_UNIT_CODE } from '@artificer-toolkit/shared'
import { describe, expect, it } from 'vitest'

import { srdSpells } from './spells/index.js'

const lines = readFileSync(new URL('./SRD_CC_v5.1.txt', import.meta.url), 'utf8').split(/\r?\n/)

/** One entry per spell: the name line, then the level/school line, then the Casting Time line. */
const srdCastingTimeLines = lines.flatMap((line, index) => {
  const match = /^Casting Time: (.+?)(?: Range:.*)?$/.exec(line)
  const levelLine = lines[index - 1] ?? ''
  if (!match || !/-level |cantrip/.test(levelLine)) return []
  return [{ name: lines[index - 2] ?? '', text: match[1] ?? '' }]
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

const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')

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

  it.each(Object.keys(ACTIVATION_EXCEPTIONS))('%s is still an exception', (name) => {
    const line = srdCastingTimeLines.find((entry) => entry.name === name)
    const [casting] = srdSpells.find((spell) => spell.label === name)?.effects ?? []
    if (!line || casting?.invocation.kind !== 'ACTION')
      throw new Error(`${name} has no casting action.`)
    expect(casting.invocation.activation?.code).not.toBe(expectedActivation(line.text))
  })
})
