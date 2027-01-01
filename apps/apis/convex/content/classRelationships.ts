import { rejectDomain } from '@artificer-toolkit/encounter-persistence/domainRejections'
import type { SubclassAuthoredDto } from '@artificer-toolkit/schema/subjects/class'
import type { QueryCtx } from '../_generated/server'
import type { Doc } from '../_generated/dataModel'
import { canReadAuthoredRoot, readAuthoredVersion, readPublishedDocument } from './documents'
import { readVerifiedPublicationDocument } from './publicationDocumentRead'

export async function requireClassParent(
  ctx: QueryCtx,
  document: SubclassAuthoredDto,
  userId: string | null,
  allowedSourceIds?: ReadonlySet<string>,
  canReadSharedRoot?: (root: Doc<'authoredRoots'>) => Promise<boolean>,
  currentImportJobId?: string,
  onRead?: (root: Doc<'authoredRoots'>) => void,
  /** A transaction-scoped root lookup; commit reuses the roots it has already read. */
  readRoot: (id: string) => Promise<Doc<'authoredRoots'> | null> = (id) =>
    ctx.db
      .query('authoredRoots')
      .withIndex('by_publicId', (q) => q.eq('id', id))
      .unique(),
  /** A transaction-scoped publication lookup; commit reuses the publications it has already read. */
  readDocument: (root: Doc<'authoredRoots'>) => Promise<unknown> = async (root) =>
    readPublishedDocument(ctx, root, await readAuthoredVersion(ctx, root, currentImportJobId))
) {
  const parent = await readRoot(document.parentClassId)
  if (
    document.parentClassId === document.id ||
    !parent ||
    parent.subjectKind !== 'CLASS' ||
    parent.systemId !== document.systemId ||
    (!(
      (allowedSourceIds === undefined || allowedSourceIds.has(parent.contentSourceId)) &&
      (await canReadAuthoredRoot(ctx, parent, userId, undefined, currentImportJobId))
    ) &&
      !(await canReadSharedRoot?.(parent)))
  )
    rejectDomain('INVALID_INPUT', 'A readable base class in the same System is required.')
  const { document: authored } = readVerifiedPublicationDocument(
    'CLASS',
    await readDocument(parent)
  )
  if (authored.category !== 'BASE')
    rejectDomain('INVALID_INPUT', 'A readable base class in the same System is required.')
  onRead?.(parent)
  return authored
}

export { assertClassRelationshipsIndexed, assertNoClassChildren } from './classRelationshipIndex'
