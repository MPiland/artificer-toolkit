import { describe, expect, it } from 'vitest'

import { sealedCharacterChanged } from '../encounterSealedCharacters.js'

const ACTOR = '11111111-1111-4111-8111-111111111111'
const rules = { projectionChecksum: 'a'.repeat(64), mechanicalContextChecksum: 'b'.repeat(64) }

type Live = Parameters<typeof sealedCharacterChanged>[1]

/** The Character as the room reads it now; only its version and checksums are compared. */
const live = (streamVersion: number, characterCurrentness = rules) =>
  ({ characterFacts: { active: { play: { streamVersion } } }, characterCurrentness }) as Live

describe('whether a waiting decision still matches its Character (RULES-9.T12)', () => {
  const sealed = { actorId: ACTOR, streamVersion: 4, currentness: rules }

  it('matches the Character it was sealed against', () => {
    expect(sealedCharacterChanged(sealed, live(4))).toBe(false)
  })

  it('goes stale on a Sheet change', () => {
    expect(sealedCharacterChanged(sealed, live(5))).toBe(true)
  })

  it.each(['projectionChecksum', 'mechanicalContextChecksum'] as const)(
    'goes stale on an edit that leaves the stream version and changes the %s',
    (key) => {
      expect(sealedCharacterChanged(sealed, live(4, { ...rules, [key]: 'c'.repeat(64) }))).toBe(
        true
      )
    }
  )

  it('does not take a version the decision itself staged for an edit', () => {
    expect(sealedCharacterChanged(sealed, live(3))).toBe(false)
  })

  it('compares the version alone where only it was kept', () => {
    const versionOnly = { ...sealed, currentness: null }
    expect(sealedCharacterChanged(versionOnly, live(4, { ...rules, projectionChecksum: '' }))).toBe(
      false
    )
    expect(sealedCharacterChanged(versionOnly, live(5))).toBe(true)
  })
})
