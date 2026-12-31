import { ConvexError } from 'convex/values'
import * as core from 'zod/v4/core'
import {
  AUTHORED_PUBLICATION_ISSUE_LIMIT,
  authoredPublicationRefusalSchema,
  toAuthoredValidationIssues
} from '@artificer-toolkit/schema/api/content'

export { parsePublicationDocument } from './publicationDocumentRead'
export { compilePublicationDocument } from '@artificer-toolkit/rules-runtime/authoredPublicationCompile'

/** Refuses publication with each document field the author must change. */
export function refusePublication(issues: Parameters<typeof toAuthoredValidationIssues>[0]): never {
  throw new ConvexError(
    authoredPublicationRefusalSchema.parse({
      code: 'PUBLICATION_INVALID',
      issues: toAuthoredValidationIssues(issues.slice(0, AUTHORED_PUBLICATION_ISSUE_LIMIT))
    })
  )
}

/** Runs a publish parse of the author's draft, so an invalid draft is refused field by field. */
export function refuseInvalidFields<TDocument>(parse: () => TDocument): TDocument {
  try {
    return parse()
  } catch (error) {
    if (error instanceof core.$ZodError) refusePublication(error.issues)
    throw error
  }
}
