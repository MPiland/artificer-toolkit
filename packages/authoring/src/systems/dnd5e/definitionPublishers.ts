import { dnd5eEncounterLifecycleReusableDefinitionDocumentDtoSchema } from '@artificer-toolkit/schema/shared/encounterLifecycle'
import { dnd5eOptionalCombatReusableDefinitionDocumentDtoSchema } from '@artificer-toolkit/schema/shared/optionalCombat'
import {
  DND5E_ENCOUNTER_LIFECYCLE_DEFINITION_FAMILY_KEY,
  DND5E_OPTIONAL_COMBAT_DEFINITION_FAMILY_KEY
} from '@artificer-toolkit/schema/systems/dnd5e/schemaExtension'
import { RULE_VALUE_KIND } from '@artificer-toolkit/shared/rules'

import { validateOptionalCombatCheckDefinitions } from '../../reusableDefinitions/optionalCombatCheckDefinitions.js'
import {
  requireExactCurrentRuntimeGraph,
  ReusableDefinitionValidationError,
  ruleGraphOutputKind,
  type ReusableDefinitionValidationInput,
  type SystemDefinitionPublisher
} from '../../reusableDefinitions/reusableDefinitionValidation.js'

async function validateEncounterLifecycleDefinition(input: ReusableDefinitionValidationInput) {
  const document = dnd5eEncounterLifecycleReusableDefinitionDocumentDtoSchema.parse(input.document)
  if (document.id !== input.root.id || document.gameSystemId !== input.root.gameSystemId) {
    throw new ReusableDefinitionValidationError(
      'Published definition identity must match its reusable definition root.'
    )
  }
  const capability = input.capabilities.get(input.root.gameSystemId)
  if (!capability) {
    throw new ReusableDefinitionValidationError(
      `No Rules Runtime capability is registered for Game System "${input.root.gameSystemId}".`
    )
  }
  const requirement =
    document.kind === 'LEGENDARY_ACTION'
      ? { pin: document.eligibilityGraph, outputName: document.eligibilityGraph.eligibleOutput }
      : { pin: document.choiceGraph, outputName: document.choiceGraph.useOutput }
  const graph = await requireExactCurrentRuntimeGraph({
    pin: requirement.pin,
    root: input.root,
    store: input.store,
    capability,
    operations: input.operations,
    policyName: 'D&D encounter lifecycle'
  })
  if (
    ruleGraphOutputKind({
      graph,
      outputName: requirement.outputName,
      capability,
      operations: input.operations
    }) !== RULE_VALUE_KIND.BOOLEAN
  ) {
    throw new ReusableDefinitionValidationError(
      'D&D encounter lifecycle graph output must resolve to a registered BOOLEAN output.'
    )
  }
  return document
}

async function validateOptionalCombatDefinition(input: ReusableDefinitionValidationInput) {
  const document = dnd5eOptionalCombatReusableDefinitionDocumentDtoSchema.parse(input.document)
  if (document.id !== input.root.id || document.gameSystemId !== input.root.gameSystemId) {
    throw new ReusableDefinitionValidationError(
      'Published definition identity must match its reusable definition root.'
    )
  }
  if (!input.capabilities.has(input.root.gameSystemId)) {
    throw new ReusableDefinitionValidationError(
      `No Rules Runtime capability is registered for Game System "${input.root.gameSystemId}".`
    )
  }
  if (!input.resolveSystemVocabulary) {
    throw new ReusableDefinitionValidationError(
      'Optional combat definition publication requires a server-owned System vocabulary resolver.'
    )
  }
  try {
    validateOptionalCombatCheckDefinitions({
      document,
      systemVocabulary: await input.resolveSystemVocabulary(input.root.gameSystemId)
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Optional combat check definition is invalid.'
    throw new ReusableDefinitionValidationError(message)
  }
  return document
}

/** The D&D System's reusable definition publishers, one per family in its schema extension. */
export const dnd5eDefinitionPublishers = [
  {
    familyKey: DND5E_ENCOUNTER_LIFECYCLE_DEFINITION_FAMILY_KEY,
    dependencyDefinitionIds(document) {
      const lifecycle =
        dnd5eEncounterLifecycleReusableDefinitionDocumentDtoSchema.safeParse(document)
      if (!lifecycle.success) return []
      return [
        lifecycle.data.kind === 'LEGENDARY_ACTION'
          ? lifecycle.data.eligibilityGraph.definitionId
          : lifecycle.data.choiceGraph.definitionId
      ]
    },
    validate: validateEncounterLifecycleDefinition
  },
  {
    familyKey: DND5E_OPTIONAL_COMBAT_DEFINITION_FAMILY_KEY,
    dependencyDefinitionIds: () => [],
    validate: validateOptionalCombatDefinition
  }
] as const satisfies readonly SystemDefinitionPublisher[]
