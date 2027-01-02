import { acolyte } from '@artificer-toolkit/source-data/srd/backgrounds/acolyte.js'
import { bard } from '@artificer-toolkit/source-data/srd/classes/bard.js'
import { fighter } from '@artificer-toolkit/source-data/srd/classes/fighter.js'
import { expect, it } from 'vitest'

import { srdBuilderPayload, srdCharacter, withSrdChoicesAnswered } from '../testing/srdBuilder.js'

/** A feature, grant or spell answer belongs to the level that asks for it, not to the level it was made at. */
it.each([
  // The Fighter keeps the Fighting Style of level 1 and loses the improvement of level 4.
  { label: 'Fighter', classId: fighter.id, from: 4, to: 3, lost: ['STALE_FEATURE_ACQUISITION'] },
  // The Bard keeps its spells and skills and loses the Expertise of level 3.
  { label: 'Bard', classId: bard.id, from: 3, to: 2, lost: ['STALE_CHOSEN_GRANT_SELECTION'] }
])(
  'keeps what a $label chose for the levels it still has',
  async ({ classId, from, to, lost }) => {
    const answered = await withSrdChoicesAnswered(
      srdCharacter({
        background: { backgroundId: acolyte.id },
        classes: [{ classId, classLevel: from }]
      })
    )
    const staleAt = async (classLevel: number) =>
      (
        await srdBuilderPayload({
          ...answered,
          intent: { ...answered.intent, classes: [{ classId, classLevel }] }
        })
      ).resolution.validations
        .map(({ code }) => code)
        .filter((code) => code.startsWith('STALE_'))

    expect(await staleAt(from)).toEqual([])
    expect(await staleAt(to)).toEqual(lost)
  },
  30_000
)
