import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { damageDtoSchema } from '@artificer-toolkit/schema/effects/damage'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'
import { resolveNodeRuntime } from './nodeRuntimeService.js'

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

describe('a pool amount that scales per level', () => {
  it.each(['DAMAGE', 'HEAL'])(
    'asks which level and which class for %s, with no table of rows',
    async (effectKind) => {
      const resolved = await resolveNodeRuntime(reader, {
        mapId: 'outcome',
        systemId: srdSystemRecord.id,
        values: {
          effectKind,
          valueKind: 'POOL',
          scalingKind: 'PER_LEVEL',
          scalingSource: 'CLASS_LEVEL'
        }
      })
      const nodes = resolved.steps
        .flatMap((step) => step.sections.flatMap((section) => section.nodes))
        .filter((node) => node.visible)
      const drawn = new Map(nodes.map((node) => [node.path.join('.'), node]))

      expect(drawn.get('scalingSource')).toMatchObject({ required: true })
      expect(drawn.get('classId')).toMatchObject({ required: true })
      expect(drawn.has('levels')).toBe(false)
    }
  )

  it('cannot be published without the level it scales by', () => {
    const damage = {
      id: 'pool',
      effectKind: 'DAMAGE',
      damageTypeId: 'fire',
      valueKind: 'POOL',
      scalingKind: 'PER_LEVEL'
    }

    expect(damageDtoSchema.safeParse(damage).success).toBe(false)
    expect(damageDtoSchema.safeParse({ ...damage, scalingSource: 'CHARACTER_LEVEL' }).success).toBe(
      true
    )
  })
})
