import { readCreatureEquipmentRecords } from '@artificer-toolkit/encounter-persistence/creatureEquipmentRecords'
import { judgeAuthoredEffectAutomation } from '@artificer-toolkit/rules-runtime/authoredEffectAutomation'
import type {
  AuthoredPublicationDocument,
  AuthoredUnautomatedEffect
} from '@artificer-toolkit/schema/api/authoredPublication'
import type { ResolvedEquipment } from '@artificer-toolkit/shared/subjects/compilers'
import type { MutationCtx } from '../_generated/server'
import { readEncounterSource } from '../encounters/blueprintSnapshots'
import { ensureSystemVocabularySnapshot } from './systemVocabulary'

/**
 * The Effects of a document being published that an Encounter cannot run, for its author to be
 * told about. Publication never depends on the verdict: when it cannot be reached, the reason is
 * logged with the document and Effect and no Effect is reported.
 */
export async function unautomatedPublishedEffects(
  ctx: MutationCtx,
  userId: string,
  subject: AuthoredPublicationDocument,
  effectiveEquipment?: ResolvedEquipment
): Promise<AuthoredUnautomatedEffect[]> {
  const { subjectKind, document } = subject
  const logFailure = (effectId: string | null, error: unknown) =>
    console.error(
      `Effect automation verdict failed for ${subjectKind} ${document.id}, ${
        effectId === null ? 'whole document' : `Effect ${effectId}`
      }: ${error instanceof Error ? error.message : String(error)}`
    )
  try {
    const { unautomatedEffects, failures } = judgeAuthoredEffectAutomation({
      subject,
      vocabulary: await ensureSystemVocabularySnapshot(ctx, document.systemId),
      ...(effectiveEquipment && { effectiveAuthored: effectiveEquipment }),
      ...(subjectKind === 'CREATURE' && {
        creatureEquipment: await readCreatureEquipmentRecords(
          (id) => readEncounterSource(ctx, userId, document.systemId, id, 'EQUIPMENT'),
          (document.equipmentLoadout ?? []).map(({ equipmentId }) => equipmentId)
        )
      })
    })
    for (const { effectId, error } of failures) logFailure(effectId, error)
    return unautomatedEffects
  } catch (error) {
    logFailure(null, error)
    return []
  }
}
