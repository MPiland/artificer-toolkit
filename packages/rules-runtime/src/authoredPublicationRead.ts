import type {
  AuthoredPublicationDocument,
  AuthoredPublishDraftInput
} from '@artificer-toolkit/schema/api/authoredPublication'
import type * as core from 'zod/v4/core'
import { backgroundAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/background'
import { classAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/class'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import { featAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/feat'
import { equipmentAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/equipment'
import { raceAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/race'
import { spellAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/spell'
import { vehicleAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/vehicle'

/**
 * A stored current document whose checksum the caller already verified. Publish and seed parse a
 * document before they checksum and store it, so a matching checksum proves the typed shape and a
 * read does not parse it again. A caller that has not verified the checksum must use
 * `parsePublicationDocument`.
 */
export function readVerifiedPublicationDocument<
  Kind extends AuthoredPublishDraftInput['subjectKind']
>(
  subjectKind: Kind,
  verifiedDocument: unknown
): Extract<AuthoredPublicationDocument, { subjectKind: Kind }> {
  return { subjectKind, document: verifiedDocument } as Extract<
    AuthoredPublicationDocument,
    { subjectKind: Kind }
  >
}

/** Validate current authored data at the publish and Session DO hydration boundaries. */
export function parsePublicationDocument(
  subjectKind: 'BACKGROUND',
  document: unknown,
  context?: core.ParseContext<core.$ZodIssue>
): Extract<AuthoredPublicationDocument, { subjectKind: 'BACKGROUND' }>
export function parsePublicationDocument(
  subjectKind: 'CLASS',
  document: unknown,
  context?: core.ParseContext<core.$ZodIssue>
): Extract<AuthoredPublicationDocument, { subjectKind: 'CLASS' }>
export function parsePublicationDocument(
  subjectKind: 'RACE',
  document: unknown,
  context?: core.ParseContext<core.$ZodIssue>
): Extract<AuthoredPublicationDocument, { subjectKind: 'RACE' }>
export function parsePublicationDocument(
  subjectKind: AuthoredPublishDraftInput['subjectKind'],
  document: unknown,
  context?: core.ParseContext<core.$ZodIssue>
): AuthoredPublicationDocument
export function parsePublicationDocument(
  subjectKind: AuthoredPublishDraftInput['subjectKind'],
  document: unknown,
  context?: core.ParseContext<core.$ZodIssue>
): AuthoredPublicationDocument {
  switch (subjectKind) {
    case 'BACKGROUND':
      return { subjectKind, document: backgroundAuthoredDtoSchema.parse(document, context) }
    case 'CLASS':
      return { subjectKind, document: classAuthoredDtoSchema.parse(document, context) }
    case 'CREATURE':
      return { subjectKind, document: creatureAuthoredDtoSchema.parse(document, context) }
    case 'FEAT':
      return { subjectKind, document: featAuthoredDtoSchema.parse(document, context) }
    case 'EQUIPMENT':
      return { subjectKind, document: equipmentAuthoredDtoSchema.parse(document, context) }
    case 'RACE':
      return { subjectKind, document: raceAuthoredDtoSchema.parse(document, context) }
    case 'SPELL':
      return { subjectKind, document: spellAuthoredDtoSchema.parse(document, context) }
    case 'VEHICLE':
      return { subjectKind, document: vehicleAuthoredDtoSchema.parse(document, context) }
  }
}
