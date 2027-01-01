import type { FeatureAuthored, OptionAuthored } from '#authored'
import { type CompiledFeatureBase, compileFeatureBase } from '#compilers'
import { compileSuccess, unwrapCompileResult, type CompileResult } from '#utils'

export interface CompiledFeatureOptionChoice {
  level: number // int
  count: number // int
  replaceCount?: number | null // int
}

/** An option as compiled: Builder reads its restrictions, which name only the Character. */
export type CompiledFeatureOption = CompiledFeatureBase & Pick<OptionAuthored, 'restrictions'>

export type CompiledFeature = CompiledFeatureBase & {
  restrictions?: FeatureAuthored['restrictions']
  section?: FeatureAuthored['section']
  optionChoices?: CompiledFeatureOptionChoice[]
  options?: CompiledFeatureOption[]
  availableAtLevel?: number
}

export function compileFeatureResult(authored: FeatureAuthored): CompileResult<CompiledFeature> {
  const base = compileFeatureBase(authored)

  const options = authored.options?.length
    ? authored.options.map((option) => ({
        ...compileFeatureBase(option),
        restrictions: option.restrictions
      }))
    : undefined

  return compileSuccess({
    ...base,
    restrictions: authored.restrictions,
    section: authored.section,
    optionChoices: authored.optionChoices,
    options,
    availableAtLevel: authored.availableAtLevel,
    order: authored.order
  })
}

export function compileFeature(authored: FeatureAuthored): CompiledFeature {
  return unwrapCompileResult(compileFeatureResult(authored))
}
