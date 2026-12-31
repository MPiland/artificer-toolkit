import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { describe, expect, it } from 'vitest'

import { parsePublicationDocument } from '../authoredPublicationRead.js'

const subclass = srdBaselineContent.subjects.classes.find((item) => item.category === 'SUBCLASS')
if (!subclass) throw new Error('SRD subclass is missing.')

describe('the publish parse of a Class', () => {
  it('names the field an invalid subclass must change, not the whole document', () => {
    expect(() =>
      parsePublicationDocument('CLASS', { ...subclass, userId: 'owner', parentClassId: 42 })
    ).toThrow(
      expect.objectContaining({ issues: [expect.objectContaining({ path: ['parentClassId'] })] })
    )
  })
})
