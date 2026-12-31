import { makeFunctionReference } from 'convex/server'
import { describe, expect, it } from 'vitest'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import {
  authoredPublishDraftInputSchema,
  type AuthoredPublishDraftInput,
  type AuthoredPublicationResult
} from '@artificer-toolkit/schema/api/authoredPublication'
import { api } from '../_generated/api'
import { importedSubject, publicationFixture } from '../../tests/fixtures/publication'

const publish = makeFunctionReference<
  'mutation',
  AuthoredPublishDraftInput,
  AuthoredPublicationResult
>('content/publication:publishDraft')

/** The ability each ability-score condition of a document names. */
function scoredAbilities(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(scoredAbilities)
  if (typeof value !== 'object' || value === null) return []
  if ('predicateCode' in value && value.predicateCode === 'ABILITY_SCORE' && 'abilities' in value)
    return [value.abilities]
  return Object.values(value).flatMap(scoredAbilities)
}

/** The same document with every ability-score condition on another ability. */
function rescored(value: unknown, ability: string): unknown {
  if (Array.isArray(value)) return value.map((entry) => rescored(entry, ability))
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      key === 'abilities' && 'predicateCode' in value && value.predicateCode === 'ABILITY_SCORE'
        ? ability
        : rescored(entry, ability)
    ])
  )
}

const { feats, equipment } = srdBaselineContent.subjects
const records = [
  { subjectKind: 'FEAT' as const, record: feats.find((feat) => feat.label === 'Grappler')! },
  {
    subjectKind: 'EQUIPMENT' as const,
    record: equipment.find((item) => item.label === 'Chain Mail')!
  }
]

describe('publishing an ability-score condition', () => {
  it.each(records)(
    'keeps the SRD $subjectKind ability and publishes another one',
    async ({ subjectKind, record }) => {
      const { first } = await publicationFixture(
        import.meta.glob('/apps/apis/convex/**/*.*s'),
        import.meta.glob('../betterAuth/**/*.*s'),
        [[importedSubject({ subjectKind, ...record, document: record })]]
      )
      const copy = await first.caller.mutation(api.content.drafts.duplicate, {
        subjectKind,
        subjectId: record.id
      })
      const saveAndPublish = async (payload: typeof copy.payload) => {
        const draft = await first.caller.mutation(api.content.drafts.save, {
          subjectKind,
          subjectId: copy.subjectId,
          systemId: copy.systemId,
          label: copy.label,
          payload
        })
        await first.caller.mutation(
          publish,
          authoredPublishDraftInputSchema.parse({
            subjectKind,
            subjectId: draft.subjectId,
            expectedDraftUpdatedAt: draft.updatedAt
          })
        )
        const reopened = await first.caller.mutation(api.content.drafts.duplicate, {
          subjectKind,
          subjectId: copy.subjectId
        })
        return scoredAbilities(reopened.payload)
      }

      const stored = scoredAbilities(record)
      expect(stored).not.toHaveLength(0)
      expect(await saveAndPublish(copy.payload)).toEqual(stored)
      expect(
        await saveAndPublish(rescored(copy.payload, 'DEXTERITY') as typeof copy.payload)
      ).toEqual(stored.map(() => 'DEXTERITY'))
    }
  )
})
