import { ConvexError } from 'convex/values'
import * as core from 'zod/v4/core'
import { legendaryActionEligibilityCapabilityRegistry } from '@artificer-toolkit/rules-runtime/platformEncounterPolicy'
import type { AuthoredPublicationDocument } from '@artificer-toolkit/schema/api/authoredPublication'
import type { ChargeUseDto } from '@artificer-toolkit/schema/shared/charge'
import {
  AUTHORED_PUBLICATION_ISSUE_LIMIT,
  authoredPublicationRefusalSchema,
  toAuthoredValidationIssues
} from '@artificer-toolkit/schema/api/content'

export { parsePublicationDocument } from './publicationDocumentRead'
export { compilePublicationDocument } from '@artificer-toolkit/rules-runtime/authoredPublicationCompile'

/**
 * How many of a union branch's own discriminants the input contradicts. A discriminant is a
 * single-value literal (or union tag) directly on the branch; deeper literals and enums of choices do not count.
 */
function kindMismatches(branch: core.$ZodIssue[]): number {
  return branch.reduce((total, issue) => {
    if (issue.code === 'invalid_union' && issue.path.length === 0 && issue.errors.length > 0) {
      return total + Math.min(...issue.errors.map(kindMismatches))
    }
    // A discriminated union with no matching variant has no branches to report.
    const contradicts =
      issue.path.length === 1 &&
      (issue.code === 'invalid_union'
        ? issue.errors.length === 0
        : issue.code === 'invalid_value' && issue.values.length === 1)
    return contradicts ? total + 1 : total
  }, 0)
}

/**
 * A failed union only says "Invalid input". When one branch is clearly the one the author meant
 * (fewest kind mismatches, then fewest issues), its own field issues are reported instead.
 */
function fieldIssues(issue: core.$ZodIssue): core.$ZodIssue[] {
  if (issue.code !== 'invalid_union') return [issue]
  const [closest, next] = issue.errors
    .map((branch) => ({
      issues: branch.flatMap(fieldIssues),
      mismatches: kindMismatches(branch)
    }))
    .sort((a, b) => a.mismatches - b.mismatches || a.issues.length - b.issues.length)
  const tied =
    next?.mismatches === closest?.mismatches && next?.issues.length === closest?.issues.length
  if (!closest || tied) return [issue]
  return closest.issues.map((nested) => ({ ...nested, path: [...issue.path, ...nested.path] }))
}

/** Refuses publication with each document field the author must change. */
export function refusePublication(issues: core.$ZodIssue[]): never {
  throw new ConvexError(
    authoredPublicationRefusalSchema.parse({
      code: 'PUBLICATION_INVALID',
      issues: toAuthoredValidationIssues(
        issues.flatMap(fieldIssues).slice(0, AUTHORED_PUBLICATION_ISSUE_LIMIT)
      )
    })
  )
}

/** Refuses a grant that turns a failed save into a success where its System would never offer it. */
export function refuseUnofferedFailedSaveChoice(
  subject: AuthoredPublicationDocument,
  itemCharges?: ChargeUseDto
): void {
  const refusals =
    legendaryActionEligibilityCapabilityRegistry
      .find(subject.document.systemId)
      ?.failedSaveSuccessRefusals(subject, itemCharges) ?? []
  if (refusals.length > 0) refusePublication(refusals)
}

/**
 * The schema calls this only for an issue no rule worded itself, whose default text is written
 * for programmers. A rule's own message always wins over it.
 */
const authorWording: core.ParseContext<core.$ZodIssue> = {
  error: (issue) =>
    issue.input == null ? 'This field is required.' : "This value isn't valid here."
}

/**
 * Runs a publish parse of the author's draft, so an invalid draft is refused field by field. The
 * parse passes `context` to its schema, which words the issues for the author.
 */
export function refuseInvalidFields<TDocument>(
  parse: (context: core.ParseContext<core.$ZodIssue>) => TDocument
): TDocument {
  try {
    return parse(authorWording)
  } catch (error) {
    if (error instanceof core.$ZodError) refusePublication(error.issues)
    throw error
  }
}
