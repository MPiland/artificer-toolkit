import { FOLLOW_UP_SAVE_TIMING, type FollowUpSaveTiming } from '@artificer-toolkit/shared/core'
import { convexOpaqueSchema, lazySchema, z } from '../zod.js'

import { savingThrowDtoSchema } from '../shared/savingThrow.js'
import { combatPerceptionRequirementDtoSchema } from '../shared/combatPerception.js'
import { damageTypeFilterDtoSchema } from '../shared/reaction.js'
import { pathLifecycleEndTriggerBySchema } from '../shared/enums.js'
import { checkConditionEndTriggers } from './condition.js'
import { resultBlockGateDtoSchema } from './resultBlockGate.js'
import {
  authoredIdentifierSchema,
  authoredNestedCollectionSchema,
  authoredReferenceCollectionSchema
} from '../shared/authoredLimits.js'
import { systemCoreCodeSchema } from '../shared/systemCoreCode.js'

const followUpSaveTimings = Object.values(FOLLOW_UP_SAVE_TIMING) as [
  FollowUpSaveTiming,
  ...FollowUpSaveTiming[]
]

const repeatPerceptionDtoSchema = lazySchema(() =>
  z.object({
    kind: z.literal('PERCEPTION'),
    observer: z.literal('TARGET'),
    subject: z.literal('SOURCE'),
    requirement: combatPerceptionRequirementDtoSchema
  })
)

/** How much a saving throw failed its DC by, from a row's `failedBy` up. */
export const failedByDtoSchema = lazySchema(() =>
  z.number().check(z.int()).check(z.gte(1)).check(z.lte(30))
)

/** What is wrong with the margins of a failed save's rows, by the row at fault (none: the list). */
export function failedByRowIssues(
  rows: readonly { failedBy: number }[]
): { row?: number; message: string }[] {
  const margins = rows.map(({ failedBy }) => failedBy)
  return [
    ...(margins.includes(1)
      ? []
      : [{ message: 'Add a row that is failed by 1 or more, so every failed save has a result.' }]),
    ...margins.flatMap((failedBy, row) =>
      margins.indexOf(failedBy) < row
        ? [
            {
              row,
              message: `Two rows are failed by ${failedBy} or more. Give each row its own number.`
            }
          ]
        : []
    )
  ]
}

export function createFollowUpSaveDtoSchema(outcomeDtoSchema: z.ZodMiniType) {
  const band = {
    endCurrent: z.boolean(),
    resultKind: z.enum(['SINGLE', 'SEQUENCE']),
    gate: z.optional(resultBlockGateDtoSchema),
    outcomes: authoredNestedCollectionSchema(convexOpaqueSchema(outcomeDtoSchema))
  }
  const branches = [
    z.object({ kind: z.literal('END') }),
    z.object({ kind: z.literal('CONTINUE') }),
    z.object({ kind: z.literal('OUTCOMES'), ...band })
  ] as const
  const branchDtoSchema = z.discriminatedUnion('kind', branches)
  const failureDtoSchema = z.discriminatedUnion('kind', [
    ...branches,
    z.object({
      kind: z.literal('FAILED_BY_TIERS'),
      results: authoredNestedCollectionSchema(
        z.object({
          id: authoredIdentifierSchema,
          order: z.number().check(z.int()),
          failedBy: failedByDtoSchema,
          ...band
        })
      ).check(z.minLength(1))
    })
  ])

  return z
    .object({
      id: authoredIdentifierSchema,
      effectKind: z.literal('FOLLOW_UP_SAVE'),
      timing: z.enum(followUpSaveTimings),
      repeatTiming: z.optional(
        z.enum(
          followUpSaveTimings.filter((timing) => timing !== 'ON_TRIGGERS_ONLY') as [
            FollowUpSaveTiming,
            ...FollowUpSaveTiming[]
          ]
        )
      ),
      repeatRollInfluence: z.optional(
        z.object({
          influence: systemCoreCodeSchema,
          when: repeatPerceptionDtoSchema
        })
      ),
      repeatAttemptGate: z.optional(
        z.object({
          allow: z.enum(['WHEN_MET', 'WHEN_UNMET']),
          when: repeatPerceptionDtoSchema
        })
      ),
      repeatTriggers: z.optional(
        authoredReferenceCollectionSchema(
          z.strictObject({
            kind: z.literal('DAMAGE_TAKEN'),
            by: pathLifecycleEndTriggerBySchema,
            damageTypeIds: z.optional(damageTypeFilterDtoSchema),
            rollInfluence: z.optional(systemCoreCodeSchema)
          })
        ).check(z.minLength(1))
      ),
      savingThrow: savingThrowDtoSchema,
      attempts: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('ONCE'), repeatOnFailure: z.optional(z.boolean()) }),
        z.object({
          kind: z.literal('THRESHOLDS'),
          successesToEnd: z.number().check(z.int()).check(z.positive()),
          failuresToResolve: z.number().check(z.int()).check(z.positive()),
          consecutive: z.boolean()
        })
      ]),
      onSuccess: branchDtoSchema,
      onFailure: failureDtoSchema,
      onDurationComplete: z.optional(branchDtoSchema)
    })
    .check(
      z.superRefine((value, context) => {
        if (
          value.attempts.kind === 'ONCE' &&
          value.attempts.repeatOnFailure === true &&
          value.timing === 'IMMEDIATE' &&
          value.repeatTiming === undefined
        ) {
          context.addIssue({
            code: 'custom',
            path: ['repeatTiming'],
            message: 'Immediate repeated saving throws require an exact repeat timing.'
          })
        }
        if (value.timing === 'ON_TRIGGERS_ONLY') {
          if (
            value.repeatTriggers === undefined ||
            !(value.attempts.kind === 'ONCE' && value.attempts.repeatOnFailure === true)
          )
            context.addIssue({
              code: 'custom',
              path: ['timing'],
              message:
                'A save made only on repeat triggers requires repeat triggers on a repeated one-time saving throw.'
            })
          for (const [policy, name] of [
            [value.repeatRollInfluence, 'repeatRollInfluence'],
            [value.repeatAttemptGate, 'repeatAttemptGate']
          ] as const)
            if (policy !== undefined)
              context.addIssue({
                code: 'custom',
                path: [name],
                message: 'A save made only on repeat triggers has no turn-end repeat to shape.'
              })
        }
        if (
          value.repeatTiming !== undefined &&
          !(value.attempts.kind === 'ONCE' && value.attempts.repeatOnFailure === true)
        ) {
          context.addIssue({
            code: 'custom',
            path: ['repeatTiming'],
            message: 'Repeat timing requires a repeated one-time saving throw.'
          })
        }
        if (
          value.repeatTriggers !== undefined &&
          !(value.attempts.kind === 'ONCE' && value.attempts.repeatOnFailure === true)
        ) {
          context.addIssue({
            code: 'custom',
            path: ['repeatTriggers'],
            message: 'Repeat triggers require a repeated one-time saving throw.'
          })
        }
        const repeatsAtTargetTurnEnd =
          value.attempts.kind === 'ONCE' &&
          value.attempts.repeatOnFailure === true &&
          (value.timing === 'TARGET_TURN_END' ||
            (value.timing === 'IMMEDIATE' && value.repeatTiming === 'TARGET_TURN_END'))
        if (value.repeatRollInfluence !== undefined && !repeatsAtTargetTurnEnd) {
          context.addIssue({
            code: 'custom',
            path: ['repeatRollInfluence'],
            message: 'Repeat roll influence requires a repeated save at the end of the target turn.'
          })
        }
        // The plan for a save made at once on application carries no gate yet, so a gate is
        // authorable only on a save first made at the end of the target turn.
        if (
          value.repeatAttemptGate !== undefined &&
          !(repeatsAtTargetTurnEnd && value.timing === 'TARGET_TURN_END')
        ) {
          context.addIssue({
            code: 'custom',
            path: ['repeatAttemptGate'],
            message:
              'A repeat attempt gate requires a repeated save first made at the end of the target turn.'
          })
        }
        // A branch gate and a failure's margin are read by the save's own graph at once, so only a
        // one-time immediate save that never repeats can carry one. Its failure is also the only
        // place a condition times itself.
        const settlesAtOnce =
          value.timing === 'IMMEDIATE' &&
          value.attempts.kind === 'ONCE' &&
          value.attempts.repeatOnFailure !== true
        for (const [branch, name] of [
          [value.onSuccess, 'onSuccess'],
          [value.onFailure, 'onFailure'],
          [value.onDurationComplete, 'onDurationComplete']
        ] as const) {
          const bands =
            branch?.kind === 'OUTCOMES'
              ? [{ band: branch, path: [name] }]
              : branch?.kind === 'FAILED_BY_TIERS'
                ? branch.results.map((row, index) => ({
                    band: row,
                    path: [name, 'results', index]
                  }))
                : []
          for (const { band, path } of bands) {
            if (band.gate !== undefined && !(settlesAtOnce && name !== 'onDurationComplete')) {
              context.addIssue({
                code: 'custom',
                path: [...path, 'gate'],
                message:
                  'A branch gate requires an immediate one-time saving throw that does not repeat.'
              })
            }
            checkConditionEndTriggers(
              band.outcomes as readonly unknown[],
              settlesAtOnce && name === 'onFailure',
              context,
              [...path, 'outcomes']
            )
          }
        }
        if (value.onFailure.kind === 'FAILED_BY_TIERS') {
          if (!settlesAtOnce)
            context.addIssue({
              code: 'custom',
              path: ['onFailure', 'kind'],
              message:
                'Only an immediate follow-up save made once can pick its result by Failed By.'
            })
          for (const { row, message } of failedByRowIssues(value.onFailure.results))
            context.addIssue({
              code: 'custom',
              path: ['onFailure', 'results', ...(row === undefined ? [] : [row, 'failedBy'])],
              message
            })
        }
        // A turn reads one perception result, so one save gates or influences its repeat, not both.
        if (value.repeatAttemptGate !== undefined && value.repeatRollInfluence !== undefined) {
          context.addIssue({
            code: 'custom',
            path: ['repeatAttemptGate'],
            message: 'A repeat attempt gate cannot be combined with repeat roll influence.'
          })
        }
      })
    )
}
