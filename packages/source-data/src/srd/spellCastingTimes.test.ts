import { readFileSync } from 'node:fs'

import {
  spellAuthoredDtoSchema,
  spellPublicationDtoSchema
} from '@artificer-toolkit/schema/subjects/spell'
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

  describe('an activation a casting effect states (D243)', () => {
    const named = (label: string) => {
      const spell = srdSpells.find((candidate) => candidate.label === label)
      if (!spell?.effects?.[0]) throw new Error(`SRD spell ${label} has no effect.`)
      return spell
    }
    /** The spell with its first Effect stating this activation. */
    const stating = (label: string, code: 'ACTION' | 'BONUS_ACTION') => {
      const spell = named(label)
      const [casting, ...later] = spell.effects ?? []
      return {
        ...spell,
        effects: [
          { ...casting, invocation: { ...casting?.invocation, activation: { code, amount: 1 } } },
          ...later
        ]
      }
    }
    const issues = (result: ReturnType<typeof spellPublicationDtoSchema.safeParse>) =>
      result.success ? [] : result.error.issues.map(({ path, message }) => ({ path, message }))

    it('is refused at publication when it differs from the casting time, in words that say what to do', () => {
      expect(
        issues(spellPublicationDtoSchema.safeParse(stating('Healing Word', 'ACTION')))
      ).toEqual([
        {
          path: ['effects', 0, 'invocation', 'activation'],
          message:
            'Effect 1 happens as the spell is cast, so it uses its casting time (1 bonus action). Clear its "Action Cost". If it is used on a later turn, link it from the effect that starts the spell.'
        }
      ])
    })

    it('stays readable in a stored spell when it differs', () => {
      expect(spellAuthoredDtoSchema.safeParse(stating('Healing Word', 'ACTION')).success).toBe(true)
    })

    it('is published when it repeats the casting time', () => {
      expect(
        spellPublicationDtoSchema.safeParse(stating('Healing Word', 'BONUS_ACTION')).success
      ).toBe(true)
    })

    it('is refused on a spell that takes minutes when it is not the action that begins the casting', () => {
      const result = spellPublicationDtoSchema.safeParse(stating('Alarm', 'BONUS_ACTION'))
      expect(issues(result).map(({ path }) => path)).toEqual([
        ['effects', 0, 'invocation', 'activation']
      ])
      expect(spellPublicationDtoSchema.safeParse(stating('Alarm', 'ACTION')).success).toBe(true)
    })

    it('is published on an effect an offer names, which the caster uses on a later turn', () => {
      const spiritualWeapon = named('Spiritual Weapon')
      expect(spiritualWeapon.castingTime).toEqual({ unit: 'BONUS_ACTION' })
      expect(
        spiritualWeapon.effects?.map(({ invocation }) =>
          invocation.kind === 'ACTION' ? invocation.activation : undefined
        )
      ).toEqual([undefined, { code: 'BONUS_ACTION', amount: 1 }])
      expect(spellPublicationDtoSchema.safeParse(spiritualWeapon).success).toBe(true)
    })

    it('is required of a reaction-trigger effect unless the spell is cast as a reaction', () => {
      const shield = named('Shield')
      expect(spellAuthoredDtoSchema.safeParse(shield).success).toBe(true)
      const result = spellAuthoredDtoSchema.safeParse({
        ...shield,
        castingTime: { unit: 'ACTION' }
      })
      expect(issues(result)[0]).toEqual({
        path: ['effects', 0, 'invocation', 'reactionTrigger'],
        message:
          "Effect 1 answers a reaction trigger, so the spell is cast as a reaction. Set the spell's casting time to Reaction, or remove the effect's reaction trigger."
      })
    })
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
