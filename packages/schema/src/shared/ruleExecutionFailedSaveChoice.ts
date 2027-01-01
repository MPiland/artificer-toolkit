import { checksumRuleDocument } from '@artificer-toolkit/shared/rules/checksum'
import { RULE_GRAPH_LIMITS } from '@artificer-toolkit/shared/rules/contracts'
import { z, lazySchema } from '../zod.js'
import { characterResourceUsageOwnerSchema } from '../projections/characterSheetState.js'
import { authoredIdentifierSchema, MAX_FAILED_SAVE_CHOICE_OPTIONS } from './authoredLimits.js'
import { characterResourcePoolIdentitySchema } from './characterResourceIdentity.js'
import {
  serverRuleExecutionD20EvidenceDtoSchema,
  serverRuleExecutionD20PolicyDtoSchema,
  serverRuleExecutionNestedD20EvidenceDtoSchema,
  type ServerRuleExecutionD20EvidenceDto,
  type ServerRuleExecutionD20PolicyDto,
  type ServerRuleExecutionNestedD20EvidenceDto
} from './ruleExecutionEvidence.js'
import { ruleCheckRollEvidenceDtoSchema } from './ruleExecutionEncounterApplications.js'
import { characterMechanicsResourceReceiptDtoSchema } from './ruleExecutionMechanics.js'
import {
  ruleExecutionChecksumSchema as checksumSchema,
  ruleExecutionIntegerSchema as integerSchema,
  ruleExecutionNonNegativeIntegerSchema as nonNegativeIntegerSchema,
  ruleExecutionPortNameSchema as portNameSchema,
  ruleExecutionPositiveIntegerSchema as positiveIntegerSchema,
  ruleExecutionUuidSchema as uuidSchema
} from './ruleExecutionPrimitives.js'
import {
  serverCompletedRuleExecutionDtoSchema,
  type ServerCompletedRuleExecutionDto
} from './ruleExecutionProtocol.js'
import { systemCoreCodeSchema } from './systemCoreCode.js'

/** Where a use that turns a failed save into a success is spent: a Creature's own Feature, or a Character's Sheet. */
const failedSaveChoiceSourceDtoSchema = lazySchema(() =>
  z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('CREATURE_FEATURE'),
      ownerFeatureId: authoredIdentifierSchema,
      chargeId: authoredIdentifierSchema
    }),
    z.strictObject({
      kind: z.literal('CHARACTER_POOL'),
      poolId: characterResourcePoolIdentitySchema,
      chargeId: authoredIdentifierSchema
    })
  ])
)
export type FailedSaveChoiceSourceDto = z.infer<typeof failedSaveChoiceSourceDtoSchema>

/** A source and what a use of it costs; `label` is the name its holder knows it by. */
const failedSaveChoiceOptionFields = () => ({
  label: z.string().check(z.minLength(1)),
  source: failedSaveChoiceSourceDtoSchema,
  cost: positiveIntegerSchema
})

/** The published lifecycle a choice runs under and its choice graph, as they were when it was offered. */
const failedSaveLifecycleFields = () => ({
  definitionId: uuidSchema,
  definitionVersion: positiveIntegerSchema,
  definitionChecksum: checksumSchema,
  choiceGraphDefinitionId: uuidSchema,
  choiceGraphDefinitionVersion: positiveIntegerSchema,
  choiceGraphDefinitionChecksum: checksumSchema,
  useOutput: portNameSchema
})

/** One offered source; `remaining` is the uses it had left when it was offered. */
const failedSaveChoiceOptionDtoSchema = lazySchema(() =>
  z.strictObject({
    useOptionId: checksumSchema,
    ...failedSaveChoiceOptionFields(),
    remaining: positiveIntegerSchema
  })
)
export type FailedSaveChoiceOptionDto = z.infer<typeof failedSaveChoiceOptionDtoSchema>

/**
 * What a failed save is offered, pinned when it is offered: the save's ability (null for a save that
 * names none, a death save), every source with a use left, and, for a Character, its Sheet's version, its play state's checksum and the offered pools' recorded usage then
 * (null when a pool had no usage row), which tell a use spent since from any other change.
 */
export const encounterFailedSaveChoicePinDtoSchema = lazySchema(() =>
  z.strictObject({
    targetActorId: uuidSchema,
    saveAbility: z.nullable(systemCoreCodeSchema),
    options: z
      .array(failedSaveChoiceOptionDtoSchema)
      .check(z.minLength(1))
      .check(z.maxLength(MAX_FAILED_SAVE_CHOICE_OPTIONS)),
    character: z.nullable(
      z.strictObject({
        streamVersion: nonNegativeIntegerSchema,
        stateChecksum: checksumSchema,
        pools: z
          .array(
            z.strictObject({
              poolId: characterResourcePoolIdentitySchema,
              used: z.nullable(nonNegativeIntegerSchema)
            })
          )
          .check(z.minLength(1))
          .check(z.maxLength(MAX_FAILED_SAVE_CHOICE_OPTIONS))
      })
    ),
    ...failedSaveLifecycleFields(),
    selectionChecksum: checksumSchema
  })
)
export type EncounterFailedSaveChoicePinDto = z.infer<typeof encounterFailedSaveChoicePinDtoSchema>

/** Seals a pin: its selection checksum covers everything offered, and each option's identity derives from it. */
export function sealFailedSaveChoicePin(
  offered: Omit<EncounterFailedSaveChoicePinDto, 'options' | 'selectionChecksum'> & {
    options: readonly Omit<FailedSaveChoiceOptionDto, 'useOptionId'>[]
  }
): EncounterFailedSaveChoicePinDto {
  const selectionChecksum = checksumRuleDocument(offered)
  return {
    ...offered,
    options: offered.options.map((option) => ({
      ...option,
      useOptionId: checksumRuleDocument({
        kind: 'USE',
        selectionChecksum,
        source: option.source
      })
    })),
    selectionChecksum
  }
}

/** The pin's selection checksum and use option identities are derived, never free-standing. */
export function validateEncounterFailedSaveChoicePin(
  pin: EncounterFailedSaveChoicePinDto,
  context: z.core.$RefinementCtx,
  path: readonly (string | number)[]
) {
  const { selectionChecksum: _selectionChecksum, options, ...offered } = pin
  const sealed = sealFailedSaveChoicePin({
    ...offered,
    options: options.map(({ useOptionId: _useOptionId, ...option }) => option)
  })
  if (sealed.selectionChecksum !== pin.selectionChecksum)
    context.addIssue({
      code: 'custom',
      path: [...path, 'selectionChecksum'],
      message: 'Failed-save choice selection checksum is invalid.'
    })
  if (
    options.some((option, index) => option.useOptionId !== sealed.options[index]?.useOptionId) ||
    new Set(options.map(({ useOptionId }) => useOptionId)).size !== options.length
  )
    context.addIssue({
      code: 'custom',
      path: [...path, 'options'],
      message: 'Failed-save choice use option identity is invalid.'
    })
}

/** How a failed-save choice ended. `UNAVAILABLE` was answered with a use that was gone by then, so the failure stands. */
const failedSaveChoiceSelectionSchema = lazySchema(() => z.enum(['DECLINE', 'USE', 'UNAVAILABLE']))

/** What was decided, and the source the answer named; null exactly when it declined. */
export const failedSaveChoiceDecisionFields = () => ({
  selection: failedSaveChoiceSelectionSchema,
  chosen: z.nullable(z.strictObject(failedSaveChoiceOptionFields())),
  choiceExecution: z.lazy(() => serverCompletedRuleExecutionDtoSchema)
})
const failedSaveChoiceDecisionDtoSchema = lazySchema(() =>
  z.strictObject(failedSaveChoiceDecisionFields())
)
export type FailedSaveChoiceDecisionDto = z.infer<typeof failedSaveChoiceDecisionDtoSchema>

/** The use a choice spends with the outcome it selected; `owner` is the Sheet pool's, null for a Creature's own Feature. */
const failedSaveSpendDtoSchema = lazySchema(() =>
  z.strictObject({
    source: failedSaveChoiceSourceDtoSchema,
    cost: positiveIntegerSchema,
    maximum: positiveIntegerSchema,
    owner: z.nullable(characterResourceUsageOwnerSchema)
  })
)
export type FailedSaveSpendDto = z.infer<typeof failedSaveSpendDtoSchema>

const effectFailedSaveDecisionDtoSchema = lazySchema(() =>
  z
    .strictObject({
      ...failedSaveChoiceDecisionFields(),
      spend: z.nullable(failedSaveSpendDtoSchema)
    })
    .check(
      z.superRefine(({ selection, chosen, spend }, context) => {
        if (
          (selection === 'DECLINE') !== (chosen === null) ||
          (selection === 'USE') !== (spend !== null) ||
          (spend !== null &&
            (spend.cost !== chosen?.cost ||
              checksumRuleDocument(spend.source) !== checksumRuleDocument(chosen.source) ||
              (spend.source.kind === 'CHARACTER_POOL') !== (spend.owner !== null)))
        )
          context.addIssue({ code: 'custom', message: 'Failed-save decision is invalid.' })
      })
    )
)
type EffectFailedSaveDecisionDto = z.infer<typeof effectFailedSaveDecisionDtoSchema>

/**
 * What a creature was offered when it failed the save of an effect that caught it. The choice waits
 * while `decision` is null; the save's own d20 is kept beside it, so a decision runs the save again on
 * the same dice.
 */
export type EffectFailedSaveChoiceDto = {
  pin: EncounterFailedSaveChoicePinDto
  decision: EffectFailedSaveDecisionDto | null
}
export const effectFailedSaveChoiceDtoSchema: z.ZodMiniType<EffectFailedSaveChoiceDto> = lazySchema(
  () =>
    z
      .strictObject({
        pin: encounterFailedSaveChoicePinDtoSchema,
        decision: z.nullable(effectFailedSaveDecisionDtoSchema)
      })
      .check(
        z.superRefine(({ pin }, context) =>
          validateEncounterFailedSaveChoicePin(pin, context, ['pin'])
        )
      )
)

/** The save a Legendary Action's target failed: its offer, and what the target decided; null while it waits. */
export type LegendaryActionFailedSaveDto = {
  offer: EncounterFailedSaveChoiceOfferDto
  decision: EffectFailedSaveDecisionDto | null
}
export const legendaryActionFailedSaveDtoSchema: z.ZodMiniType<LegendaryActionFailedSaveDto> =
  lazySchema(() =>
    z.strictObject({
      offer: encounterFailedSaveChoiceOfferDtoSchema,
      decision: z.nullable(effectFailedSaveDecisionDtoSchema)
    })
  )

/**
 * A failed damage save (Concentration, a repeat save or massive damage) held for its creature's choice:
 * the d20 as it was rolled, with every die a window added, and what was offered.
 */
export type HeldDamageSaveDto = {
  d20: z.infer<typeof ruleCheckRollEvidenceDtoSchema>
  pin: EncounterFailedSaveChoicePinDto
}
export const heldDamageSaveDtoSchema: z.ZodMiniType<HeldDamageSaveDto> = lazySchema(() =>
  z
    .strictObject({
      d20: z.lazy(() => ruleCheckRollEvidenceDtoSchema),
      pin: encounterFailedSaveChoicePinDtoSchema
    })
    .check(
      z.superRefine(({ pin }, context) =>
        validateEncounterFailedSaveChoicePin(pin, context, ['pin'])
      )
    )
)

/**
 * What a creature decided about its failed damage save. `spent` is the use as its commit spent it, with
 * the Sheet version that left for a Character, which undo gives back; null when nothing was spent.
 */
export type DamageSaveFailedSaveChoiceDto = {
  pin: EncounterFailedSaveChoicePinDto
  decision: EffectFailedSaveDecisionDto
  spent: { beforeUsed: number; afterUsed: number; characterStreamVersion: number | null } | null
}
export const damageSaveFailedSaveChoiceDtoSchema: z.ZodMiniType<DamageSaveFailedSaveChoiceDto> =
  lazySchema(() =>
    z
      .strictObject({
        pin: encounterFailedSaveChoicePinDtoSchema,
        decision: effectFailedSaveDecisionDtoSchema,
        spent: z.nullable(
          z.strictObject({
            beforeUsed: nonNegativeIntegerSchema,
            afterUsed: positiveIntegerSchema,
            characterStreamVersion: z.nullable(nonNegativeIntegerSchema)
          })
        )
      })
      .check(
        z.superRefine(({ decision: { spend }, pin, spent }, context) => {
          validateEncounterFailedSaveChoicePin(pin, context, ['pin'])
          if (
            (spend === null) !== (spent === null) ||
            (spend &&
              spent &&
              (spent.afterUsed !== spent.beforeUsed + spend.cost ||
                spent.afterUsed > spend.maximum ||
                (spend.owner === null) !== (spent.characterStreamVersion === null)))
          )
            context.addIssue({
              code: 'custom',
              path: ['spent'],
              message: 'A failed damage save records exactly the use it spent.'
            })
        })
      )
  )

/** The use a choice spent on its Character's own Sheet: the pool, its owner and its uses before and after. */
export const failedSavePoolConsumptionDtoSchema = lazySchema(() =>
  z.extend(characterMechanicsResourceReceiptDtoSchema, { owner: characterResourceUsageOwnerSchema })
)
export type FailedSavePoolConsumptionDto = z.infer<typeof failedSavePoolConsumptionDtoSchema>

/** What seals a held failed save: its execution, its target as it stood, what was offered and the save's d20 policy. */
const failedSaveSealFields = () => ({
  originalExecutionChecksum: checksumSchema,
  targetStateChecksum: checksumSchema,
  pin: encounterFailedSaveChoicePinDtoSchema,
  d20: z.lazy(() => serverRuleExecutionD20PolicyDtoSchema)
})

/** A follow-up save that failed after its action's hit: its d20, and every die the OUTCOME had rolled by then. */
export type FailedFollowUpSaveDto = {
  d20: ServerRuleExecutionNestedD20EvidenceDto
  dice: { requestId: string; value: number }[]
}

export type EncounterFailedSaveChoiceOfferDto = {
  originalExecution: ServerCompletedRuleExecutionDto
  originalD20: ServerRuleExecutionD20EvidenceDto
  d20: ServerRuleExecutionD20PolicyDto
  originalExecutionChecksum: string
  targetStateChecksum: string
  pin: EncounterFailedSaveChoicePinDto
  followUp: FailedFollowUpSaveDto | null
}

/**
 * A failed save held for its creature's choice to succeed instead: the sealed TEST execution and its
 * d20, the exact policy of the failed save, and what was offered. The TEST is the failed save, or the
 * hit whose follow-up save failed (`followUp`).
 */
// Explicitly typed so the pending-context declarations stay within the compiler's size limit (TS7056).
export const encounterFailedSaveChoiceOfferDtoSchema: z.ZodMiniType<EncounterFailedSaveChoiceOfferDto> =
  lazySchema(() =>
    z.strictObject({
      originalExecution: z.lazy(() => serverCompletedRuleExecutionDtoSchema),
      originalD20: z.lazy(() => serverRuleExecutionD20EvidenceDtoSchema),
      ...failedSaveSealFields(),
      followUp: z.nullable(
        z.strictObject({
          d20: z.lazy(() => serverRuleExecutionNestedD20EvidenceDtoSchema),
          dice: z
            .array(
              z.strictObject({
                requestId: z.string().check(z.minLength(1)).check(z.maxLength(256)),
                value: integerSchema
              })
            )
            .check(z.minLength(1))
            .check(z.maxLength(RULE_GRAPH_LIMITS.NODES))
        })
      )
    })
  )

export type FailedSaveChoiceAuditDto = FailedSaveChoiceDecisionDto & {
  originalExecutionChecksum: string
  targetStateChecksum: string
  pin: EncounterFailedSaveChoicePinDto
  d20: ServerRuleExecutionD20PolicyDto
  /** The follow-up save that failed after the TEST's hit; null when the TEST itself failed. */
  followUpD20: ServerRuleExecutionNestedD20EvidenceDto | null
}

/** Server-only evidence of a decided choice, retained by the OUTCOME that follows it. */
export const failedSaveChoiceAuditDtoSchema: z.ZodMiniType<FailedSaveChoiceAuditDto> = lazySchema(
  () =>
    z.strictObject({
      ...failedSaveChoiceDecisionFields(),
      ...failedSaveSealFields(),
      followUpD20: z.nullable(z.lazy(() => serverRuleExecutionNestedD20EvidenceDtoSchema))
    })
)

export type FailedSaveChoiceRecordDto = {
  selectedIndex: 0 | 1
  use: boolean
  selection: FailedSaveChoiceDecisionDto['selection']
  chosen: FailedSaveChoiceDecisionDto['chosen']
  /** Whether the outcome spent the use. A use that went elsewhere before the outcome landed spends nothing. */
  spent: boolean
  lifecycle: {
    definitionId: string
    definitionVersion: number
    definitionChecksum: string
    choiceGraphDefinitionId: string
    choiceGraphDefinitionVersion: number
    choiceGraphDefinitionChecksum: string
    useOutput: string
    interruptedStage: 'AFTER_FAILED_SAVE_BEFORE_OUTCOME'
    replacement: 'SAVE_SUCCESS'
  }
  /** The choice-graph completion is nested evidence, never the action receipt root. */
  execution: ServerCompletedRuleExecutionDto
  originalExecution: ServerCompletedRuleExecutionDto
  originalExecutionChecksum: string
  originalD20: ServerRuleExecutionD20EvidenceDto
  /** The follow-up save that failed after the original TEST's hit; null when that TEST is the failed save. */
  followUpD20: ServerRuleExecutionNestedD20EvidenceDto | null
}

/** What a target's settled outcome records of the choice its failed save held for. */
export const failedSaveChoiceRecordDtoSchema: z.ZodMiniType<FailedSaveChoiceRecordDto> = lazySchema(
  () =>
    z
      .strictObject({
        selectedIndex: z.union([z.literal(0), z.literal(1)]),
        use: z.boolean(),
        selection: failedSaveChoiceSelectionSchema,
        chosen: z.nullable(z.strictObject(failedSaveChoiceOptionFields())),
        spent: z.boolean(),
        lifecycle: z.strictObject({
          ...failedSaveLifecycleFields(),
          interruptedStage: z.literal('AFTER_FAILED_SAVE_BEFORE_OUTCOME'),
          replacement: z.literal('SAVE_SUCCESS')
        }),
        execution: z.lazy(() => serverCompletedRuleExecutionDtoSchema),
        originalExecution: z.lazy(() => serverCompletedRuleExecutionDtoSchema),
        originalExecutionChecksum: checksumSchema,
        originalD20: z.lazy(() => serverRuleExecutionD20EvidenceDtoSchema),
        followUpD20: z.nullable(z.lazy(() => serverRuleExecutionNestedD20EvidenceDtoSchema))
      })
      .check(
        z.superRefine((value, context) => {
          if (
            value.use !== (value.selection === 'USE') ||
            value.use !== (value.selectedIndex === 1) ||
            (value.spent && !value.use) ||
            (value.selection === 'DECLINE') !== (value.chosen === null) ||
            (value.followUpD20?.resultPath ?? value.originalExecution.outputs.resultPath) !==
              'ON_SAVE_FAIL' ||
            checksumRuleDocument(value.originalExecution) !== value.originalExecutionChecksum
          )
            context.addIssue({
              code: 'custom',
              message: 'Failed-save choice evidence is invalid.'
            })
        })
      )
)

/** Whether a target's outcome spent exactly the use its choice recorded as spent, and nothing otherwise. */
export function failedSaveChoiceSpendMatches(input: {
  record: FailedSaveChoiceRecordDto | null
  source: FailedSaveChoiceSourceDto | null
  cost: number
}): boolean {
  const { record, source, cost } = input
  if (source === null || !record?.spent) return source === null && !record?.spent
  return (
    record.chosen !== null &&
    checksumRuleDocument(record.chosen.source) === checksumRuleDocument(source) &&
    record.chosen.cost === cost
  )
}
