import { type ReceiptD20ContributorDto } from '@artificer-toolkit/schema/shared/ruleExecutionEvidence'
import { compareCanonicalD20Contributors } from '@artificer-toolkit/shared/rules'
import { Dnd5eEffectActionCompilerError } from './effectActionContracts.js'
import { resolveDnd5eRollMode } from './rollModePolicy.js'

/**
 * The target's save for one ability. A save against a condition the action imposes also takes the
 * grants scoped to that condition (Steel Will against frightened), merged across such conditions.
 */
export function selectDnd5eTargetSavingThrow(input: {
  savingThrowDefinitions: unknown
  abilityDefinitionId: string
  conditionIds: readonly string[]
}): {
  modifier: number
  rollMode: 'NORMAL' | 'ADVANTAGE' | 'DISADVANTAGE'
  contributors: ReceiptD20ContributorDto[]
} {
  type SaveDefinition = {
    conditionTypeId: unknown
    modifier: number
    rollMode: 'NORMAL' | 'ADVANTAGE' | 'DISADVANTAGE'
    contributors: ReceiptD20ContributorDto[]
  }
  if (!Array.isArray(input.savingThrowDefinitions))
    throw new Dnd5eEffectActionCompilerError('D&D target saving throws are unavailable.')
  const definitions = input.savingThrowDefinitions.flatMap(
    (candidate: unknown): SaveDefinition[] => {
      const row =
        typeof candidate === 'object' && candidate !== null
          ? (candidate as Record<string, unknown>)
          : null
      if (
        row === null ||
        row.abilityDefinitionId !== input.abilityDefinitionId ||
        row.ruleDefinitionId !== undefined
      )
        return []
      if (typeof row.modifier !== 'number' || !Number.isSafeInteger(row.modifier))
        throw new Dnd5eEffectActionCompilerError('D&D target save modifier is unavailable.')
      const rollMode = row.rollMode
      if (rollMode !== 'NORMAL' && rollMode !== 'ADVANTAGE' && rollMode !== 'DISADVANTAGE')
        throw new Dnd5eEffectActionCompilerError('D&D target save roll mode is invalid.')
      const contributors = (Array.isArray(row.contributors) ? row.contributors : []).map(
        ({ sourceId, grantId, domainKey, influence, source }: ReceiptD20ContributorDto) => ({
          sourceId,
          grantId,
          domainKey,
          influence,
          source
        })
      )
      return [
        {
          conditionTypeId: row.conditionTypeId,
          modifier: row.modifier,
          rollMode,
          contributors
        }
      ]
    }
  )
  const base = definitions.find((definition) => definition.conditionTypeId === undefined)
  if (base === undefined)
    throw new Dnd5eEffectActionCompilerError('D&D target save modifier is unavailable.')
  const conditional = definitions.filter(
    (definition) =>
      typeof definition.conditionTypeId === 'string' &&
      input.conditionIds.includes(definition.conditionTypeId)
  )
  if (conditional.length === 0) return base
  const contributors = [
    ...new Map(
      conditional
        .flatMap((definition) => definition.contributors)
        .map((contributor) => [JSON.stringify(contributor), contributor])
    ).values()
  ].sort(compareCanonicalD20Contributors)
  return {
    modifier: conditional.reduce(
      (sum, definition) => sum + definition.modifier - base.modifier,
      base.modifier
    ),
    rollMode: resolveDnd5eRollMode(contributors).rollMode,
    contributors
  }
}
