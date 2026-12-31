import { makeFunctionReference } from 'convex/server'
import { describe, expect, it } from 'vitest'
import {
  authoredPublishDraftInputSchema,
  type AuthoredPublicationResult,
  type AuthoredPublishDraftInput
} from '@artificer-toolkit/schema/api/authoredPublication'
import { bard } from '@artificer-toolkit/source-data/srd/classes/bard.js'
import { druid } from '@artificer-toolkit/source-data/srd/classes/druid.js'
import { spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import { heatMetal } from '@artificer-toolkit/source-data/srd/spells/heat-metal.js'
import { importedSubject, publicationFixture } from '../../tests/fixtures/publication'
import { api } from '../_generated/api'

const publish = makeFunctionReference<
  'mutation',
  AuthoredPublishDraftInput,
  AuthoredPublicationResult
>('content/publication:publishDraft')

describe('a path with no result', () => {
  it('saves in a draft and is refused at publication', async () => {
    const { first } = await publicationFixture(
      import.meta.glob('/apps/apis/convex/**/*.*s'),
      import.meta.glob('../betterAuth/**/*.*s'),
      [
        [importedSubject({ subjectKind: 'SPELL', ...heatMetal, document: heatMetal })],
        ...[bard, druid].map((record) => [
          importedSubject({ subjectKind: 'CLASS', ...record, document: record })
        ])
      ]
    )
    const copy = await first.caller.mutation(api.content.drafts.duplicate, {
      subjectKind: 'SPELL',
      subjectId: heatMetal.id
    })
    const publishDraft = (draft: { updatedAt?: string }) =>
      first.caller.mutation(
        publish,
        authoredPublishDraftInputSchema.parse({
          subjectKind: 'SPELL',
          subjectId: copy.subjectId,
          expectedDraftUpdatedAt: draft.updatedAt
        })
      )
    const [effect, ...laterEffects] = spellEffectsAsCast(heatMetal)
    if (!effect) throw new Error('SRD Heat Metal has no effect.')
    const [path, ...laterPaths] = effect.paths
    if (path?.selectionKind !== 'FIXED') throw new Error('SRD Heat Metal opens on a fixed path.')
    const save = (results: typeof path.results) =>
      first.caller.mutation(api.content.drafts.save, {
        subjectKind: 'SPELL',
        subjectId: copy.subjectId,
        systemId: copy.systemId,
        label: copy.label,
        payload: {
          ...copy.payload,
          effects: [{ ...effect, paths: [{ ...path, results }, ...laterPaths] }, ...laterEffects]
        }
      })

    const emptied = await save([])
    expect(emptied.payload).toHaveProperty(['effects', 0, 'paths', 0, 'results'], [])
    await expect(publishDraft(emptied)).rejects.toThrow()

    await expect(publishDraft(await save(path.results))).resolves.toMatchObject({
      subjectId: copy.subjectId
    })
  })
})
