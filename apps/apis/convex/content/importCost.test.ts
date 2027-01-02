import { convexTest } from '../../tests/convexTest'
import { describe, expect, it, vi } from 'vitest'
import { prepareSrdImport } from '@artificer-toolkit/source-data/srd/import.js'
import { classAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/class'
import { internal } from '../_generated/api'
import schema from '../schema'
import { classDerivedArgs } from '../../tests/fixtures/publication'
import { parsePublicationDocument } from './publicationDocumentRead'

/**
 * How many property reads parsing one canonical document may take. An import mutation has 1 s of user
 * time and its parse is the part that grows with the schema, so this bounds the parse without a
 * clock. The heaviest document, the SRD Monk, takes about 18,000 reads. It took 110,000 while a
 * restriction was parsed as every subject in turn, and its import then ran out of time on staging.
 */
const PARSE_READ_BUDGET = 25_000

/** `value`, calling `onRead` for every property the parse reads at any depth. */
function counted(value: unknown, onRead: () => void): unknown {
  if (value === null || typeof value !== 'object') return value
  return new Proxy(value, {
    get: (target, key) => {
      onRead()
      return counted(Reflect.get(target, key), onRead)
    }
  })
}

const manifest = prepareSrdImport()

describe('the work of one import mutation', () => {
  it('parses every canonical document within the read budget', () => {
    const over = manifest.subjects.flatMap(({ subjectKind, label, document }) => {
      let reads = 0
      parsePublicationDocument(
        subjectKind,
        counted(document, () => reads++)
      )
      return reads > PARSE_READ_BUDGET ? [`${subjectKind} ${label}: ${reads} reads`] : []
    })
    expect(over).toEqual([])
  })

  it('parses a Class once, and its parent not at all, however it is imported', async () => {
    const subclass = manifest.subjects.find(({ label }) => label === 'Way of the Open Hand')
    if (!subclass) throw new Error('Missing SRD Subclass.')
    const { parentClassId } = classDerivedArgs(subclass)
    const base = manifest.subjects.find(({ id }) => id === parentClassId)
    if (!base) throw new Error('Missing SRD parent Class.')
    const t = convexTest(schema, import.meta.glob('/apps/apis/convex/**/*.*s'))
    await t.mutation(internal.content.import.bootstrap, {
      systems: manifest.systems,
      contentSource: manifest.contentSource,
      catalogue: manifest.catalogue
    })
    const parse = vi.spyOn(classAuthoredDtoSchema._zod, 'run')
    const parses = async (subject: typeof subclass) => {
      parse.mockClear()
      await t.mutation(internal.content.import.importSubjects, {
        contentSourceId: manifest.contentSource.id,
        subjects: [subject]
      })
      return parse.mock.calls.length
    }
    const inserted = [await parses(base), await parses(subclass)]
    const unchanged = [await parses(base), await parses(subclass)]
    expect({ inserted, unchanged }).toEqual({ inserted: [1, 1], unchanged: [1, 1] })
  }, 120_000)
})
