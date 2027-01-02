import assert from 'node:assert/strict'
import { api } from '@artificer-toolkit/apis/convex/api'
import {
  backgroundAuthoredDtoSchema,
  type BackgroundAuthoredDto
} from '@artificer-toolkit/schema/subjects/background'
import {
  featAuthoredDtoSchema,
  type FeatAuthoredDto
} from '@artificer-toolkit/schema/subjects/feat'
import { acolyte } from '@artificer-toolkit/source-data/srd/backgrounds/acolyte.js'
import { grappler } from '@artificer-toolkit/source-data/srd/feats/grappler.js'
import { connectFixtureAccount } from './characterCleanup'

type FixtureClient = Awaited<ReturnType<typeof connectFixtureAccount>>['client']

/**
 * The SRD has no feature that lets a Character choose a feat, so the journey publishes a copy of the
 * Acolyte Background with one. It stays in the disposable fixture account.
 */
export async function publishFeatChoiceBackground(
  label: string,
  featureLabel: string,
  featId: string = grappler.id
) {
  const { client } = await connectFixtureAccount()
  await publishCopy(client, 'BACKGROUND', acolyte.id, label, (payload) => {
    const source = backgroundAuthoredDtoSchema.parse(payload)
    const features = source.features ?? []
    return backgroundAuthoredDtoSchema.parse({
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
                featIds: [featId],
                order: 0
              }
            ]
          }
        }
      ]
    })
  })
}

/** A feat that asks for a language, for one of its feature's options, and for that option's skill. */
export async function publishFeatWithChoices(label: string): Promise<string> {
  const { client } = await connectFixtureAccount()
  const choice = (proficiencyKind: 'LANGUAGE' | 'SKILL') => ({
    id: crypto.randomUUID(),
    grantKind: 'PROFICIENCY_GRANT',
    proficiencyKind,
    selectionKind: 'CHOSEN',
    scalingKind: 'NONE',
    level: 'FULL',
    count: 1,
    selectionDuplicatePolicy: 'UNIQUE',
    authoringModeKind: 'ALL',
    order: 0
  })
  return publishCopy(client, 'FEAT', grappler.id, label, (payload) => {
    const { id, systemId, userId } = featAuthoredDtoSchema.parse(payload)
    return featAuthoredDtoSchema.parse({
      id,
      systemId,
      userId,
      label,
      description: 'You study the words and ways of other peoples.',
      grants: { proficiencies: [choice('LANGUAGE')] },
      features: [
        {
          id: crypto.randomUUID(),
          label: 'Specialty',
          description: 'Choose what you studied most.',
          order: 0,
          optionChoices: [{ level: 1, count: 1 }],
          options: [
            {
              id: crypto.randomUUID(),
              label: 'Guide',
              description: 'You gain proficiency in a skill of your choice.',
              order: 0,
              grants: { proficiencies: [choice('SKILL')] }
            }
          ]
        }
      ]
    })
  })
}

async function publishCopy(
  client: FixtureClient,
  subjectKind: 'BACKGROUND' | 'FEAT',
  sourceId: string,
  label: string,
  edit: (payload: unknown) => BackgroundAuthoredDto | FeatAuthoredDto
): Promise<string> {
  const copy = await client.mutation(api.content.drafts.duplicate, {
    subjectKind,
    subjectId: sourceId
  })
  const saved = await client.mutation(api.content.drafts.save, {
    subjectKind,
    subjectId: copy.subjectId,
    systemId: copy.systemId,
    label,
    payload: edit(copy.payload)
  })
  assert.ok(saved.updatedAt)
  await client.mutation(api.content.publication.publishDraft, {
    subjectKind,
    subjectId: copy.subjectId,
    expectedDraftUpdatedAt: saved.updatedAt
  })
  return copy.subjectId
}
