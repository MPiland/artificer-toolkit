import { describe, expect, it } from 'vitest'

import { resolveNodeRuntime } from '@artificer-toolkit/authoring/nodeRuntime'
import { createSrdNodeRuntimeReader } from '@artificer-toolkit/authoring/tests/srdSourceReader'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { clayGolem } from '@artificer-toolkit/source-data/srd/creatures/clay-golem.js'
import { drow } from '@artificer-toolkit/source-data/srd/creatures/drow.js'
import { mummyLord } from '@artificer-toolkit/source-data/srd/creatures/mummy-lord.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { getAuthoringProgress } from '../validation/authoringProgress'

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

describe('activating a copy of an SRD record', () => {
  // Clay Golem's granted action names no action beside its weapon attack; Mummy Lord's and
  // the Drow's failed saves pick a result by Failed By. All publish, so none may hold Activate back.
  it.each([clayGolem, mummyLord, drow])(
    'leaves no required field to fill on a copy of $label',
    { timeout: 120_000 },
    async (creature) => {
      const values = JSON.parse(JSON.stringify(creature)) as Record<string, unknown>
      const model = await resolveNodeRuntime(reader, {
        mapId: 'creature',
        systemId: srdSystemRecord.id,
        values
      })

      const progress = getAuthoringProgress({ model, values })

      expect(progress.summary.incompleteCount).toBe(0)
      expect(progress.canFinalize).toBe(true)
    }
  )
})
