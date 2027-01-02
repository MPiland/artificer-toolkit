import assert from 'node:assert/strict'
import { api } from '@artificer-toolkit/apis/convex/api'
import { backgroundAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/background'
import { acolyte } from '@artificer-toolkit/source-data/srd/backgrounds/acolyte.js'
import { grappler } from '@artificer-toolkit/source-data/srd/feats/grappler.js'
import { connectFixtureAccount } from './characterCleanup'

/**
 * The SRD has no feature that lets a Character choose a feat, so the journey publishes a copy of the
 * Acolyte Background with one. It stays in the disposable fixture account.
 */
export async function publishFeatChoiceBackground(label: string, featureLabel: string) {
  const { client } = await connectFixtureAccount()
  const copy = await client.mutation(api.content.drafts.duplicate, {
    subjectKind: 'BACKGROUND',
    subjectId: acolyte.id
  })
  const source = backgroundAuthoredDtoSchema.parse(copy.payload)
  const features = source.features ?? []
  const background = backgroundAuthoredDtoSchema.parse({
    ...source,
    label,
    features: [
      ...features,
      {
        id: crypto.randomUUID(),
        label: featureLabel,
        description: 'Choose a feat.',
        availableAtLevel: 1,
        order: features.length,
        grants: {
          feats: [
            {
              id: crypto.randomUUID(),
              grantKind: 'FEAT_GRANT',
              selectionKind: 'CHOSEN',
              scalingKind: 'NONE',
              count: 1,
              selectionDuplicatePolicy: 'UNIQUE',
              authoringModeKind: 'SELECTED',
              featIds: [grappler.id],
              order: 0
            }
          ]
        }
      }
    ]
  })
  const saved = await client.mutation(api.content.drafts.save, {
    subjectKind: 'BACKGROUND',
    subjectId: copy.subjectId,
    systemId: copy.systemId,
    label,
    payload: background
  })
  assert.ok(saved.updatedAt)
  await client.mutation(api.content.publication.publishDraft, {
    subjectKind: 'BACKGROUND',
    subjectId: copy.subjectId,
    expectedDraftUpdatedAt: saved.updatedAt
  })
}
