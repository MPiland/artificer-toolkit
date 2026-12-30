import type { ConvexReactClient } from 'convex/react'
import { api } from '@artificer-toolkit/apis/convex/api'
import { authoredDraftCommandInputSchema } from '@artificer-toolkit/schema/api/authoredDrafts'
import { authoredPublishDraftInputSchema } from '@artificer-toolkit/schema/api/authoredPublication'
import type { BackgroundAuthoringInputDto } from '@artificer-toolkit/schema/subjects/background'
import type { FeatAuthoringInputDto } from '@artificer-toolkit/schema/subjects/feat'
import type { ClassFormValues } from '../domains/classes/classAuthoring.utils'
import type { CreatureDraftPayload } from '../domains/creatures/creatureAuthoring.utils'
import type { EquipmentDraftPayload } from '../domains/equipment/equipmentAuthoring.utils'
import type { RaceDraftPayload } from '../domains/races/raceAuthoring.utils'
import type { SpellFormValues } from '../domains/spells/spellAuthoring.utils'
import type { VehicleDraftPayload } from '../domains/vehicles/vehicleAuthoring.utils'

type AuthoredOperationsSubjectKind =
  | 'BACKGROUND'
  | 'CLASS'
  | 'FEAT'
  | 'EQUIPMENT'
  | 'RACE'
  | 'CREATURE'
  | 'SPELL'
  | 'VEHICLE'
/** What a form may save: unfinished values are allowed, and the server validates activation. */
type AuthoredPayload<TSubjectKind extends AuthoredOperationsSubjectKind> =
  TSubjectKind extends 'BACKGROUND'
    ? BackgroundAuthoringInputDto
    : TSubjectKind extends 'CLASS'
      ? ClassFormValues
      : TSubjectKind extends 'FEAT'
        ? FeatAuthoringInputDto
        : TSubjectKind extends 'EQUIPMENT'
          ? EquipmentDraftPayload
          : TSubjectKind extends 'RACE'
            ? RaceDraftPayload
            : TSubjectKind extends 'CREATURE'
              ? CreatureDraftPayload
              : TSubjectKind extends 'SPELL'
                ? SpellFormValues
                : VehicleDraftPayload

export function createAuthoredOperations<TSubjectKind extends AuthoredOperationsSubjectKind>(
  subjectKind: TSubjectKind,
  client?: ConvexReactClient
) {
  function requireClient() {
    if (!client) throw new Error(`${subjectKind} authoring requires the current Convex client.`)
    return client
  }

  const saveDraft = (payload: AuthoredPayload<TSubjectKind>) =>
    requireClient().mutation(
      api.content.drafts.save,
      authoredDraftCommandInputSchema.parse({
        subjectKind,
        subjectId: payload.id,
        systemId: payload.systemId,
        label: payload.label,
        payload
      })
    )

  return {
    saveDraft,
    async activate(payload: AuthoredPayload<TSubjectKind>) {
      const draft = await saveDraft(payload)
      const publication = authoredPublishDraftInputSchema.parse({
        subjectKind,
        subjectId: draft.subjectId,
        expectedDraftUpdatedAt: draft.updatedAt
      })
      const published =
        subjectKind === 'CLASS'
          ? await requireClient().action(api.content.classPublicationActions.publishDraft, {
              ...publication,
              subjectKind: 'CLASS'
            })
          : await requireClient().mutation(api.content.publication.publishDraft, {
              ...publication,
              subjectKind
            })
      return {
        publicId: published.publicId,
        item: { id: published.subjectId, label: draft.label },
        unautomatedEffects: published.unautomatedEffects
      }
    },
    async deleteActive(subjectId: string) {
      await requireClient().mutation(api.content.deletion.deleteActive, {
        subjectKind,
        subjectId
      })
    },
    async discardDraft(subjectId: string) {
      await requireClient().mutation(api.content.drafts.discard, {
        subjectKind,
        subjectId
      })
    },
    duplicate: (subjectId: string) =>
      requireClient().mutation(api.content.drafts.duplicate, {
        subjectKind,
        subjectId
      })
  }
}
