import type { CharacterRulePolicyOutput } from '@artificer-toolkit/schema/api/characterRules'
import type { SystemVocabularySnapshot } from '@artificer-toolkit/schema/projections/systemVocabulary'
import type { ReceiptD20ContributorDto } from '@artificer-toolkit/schema/shared/ruleExecutionEvidence'
import { postgresUuidSchema } from '@artificer-toolkit/schema/shared/postgresUuid'
import { modifierRollInfluence } from '@artificer-toolkit/shared/core'
import {
  compareCanonicalD20Contributors,
  rollModeContributorSourceOfMechanicSource
} from '@artificer-toolkit/shared/rules'

import { hasConcentrationSaveRestriction } from '../../grantRestrictions.js'
import {
  DND5E_CHARACTER_WIDE_TARGET,
  dnd5eAcceptedModifierApplicability,
  dnd5eFoldedModifierApplicability,
  dnd5eModifierApplies,
  dnd5eSaveRequiresSourceSight,
  type Dnd5eConcentrationSave
} from './modifierApplicability.js'
import { resolveDnd5eRollMode } from './rollModePolicy.js'

type CharacterRollMode = CharacterRulePolicyOutput['rollModes']['initiative']

type CharacterRollContributor =
  CharacterRulePolicyOutput['rollContributorEvidence']['initiative'][number]

/** A save against one condition, which adds the grants scoped to it. */
type ScopedSavingThrow = {
  abilityId: string
  conditionTypeId: string
  /** Each group's roll influence, or null for a bonus or penalty. */
  groups: Map<string, string | null>
}

function scopedSavingThrows(output: CharacterRulePolicyOutput): ScopedSavingThrow[] {
  const scoped = new Map<string, ScopedSavingThrow>()
  for (const modifier of output.grantFold.modifiers) {
    const influence = modifierRollInfluence(modifier)
    if (
      (modifier.modifierKind !== 'BONUS' &&
        modifier.modifierKind !== 'PENALTY' &&
        influence === null) ||
      !dnd5eModifierApplies(
        dnd5eAcceptedModifierApplicability(modifier),
        DND5E_CHARACTER_WIDE_TARGET
      )
    )
      continue
    const { domain } = modifier
    const abilityId = domain.ability
    if (dnd5eSaveRequiresSourceSight(modifier)) continue
    if (modifier.valueDomainCode !== 'SAVING_THROW_MODIFIER' || abilityId === undefined) continue
    const conditionTypeId = postgresUuidSchema.safeParse(domain.conditionTypeId)
    if (!conditionTypeId.success) continue
    const key = `${abilityId}:${conditionTypeId.data}`
    const entry = scoped.get(key) ?? {
      abilityId,
      conditionTypeId: conditionTypeId.data,
      groups: new Map()
    }
    entry.groups.set(modifier.domainKey, influence)
    scoped.set(key, entry)
  }
  return [...scoped.values()]
}

function canonicalizeRollContributors<Contributor extends ReceiptD20ContributorDto>(
  contributors: readonly Contributor[]
): Contributor[] {
  const ordered = [...contributors].sort(compareCanonicalD20Contributors)
  for (let index = 1; index < ordered.length; index += 1) {
    const prior = ordered[index - 1]!
    const current = ordered[index]!
    if (
      prior.sourceId === current.sourceId &&
      prior.grantId === current.grantId &&
      prior.domainKey === current.domainKey &&
      prior.influence === current.influence
    ) {
      throw new Error('Character saving-throw contributors must be unique.')
    }
  }
  return ordered
}

function resolveRollMode(
  contributors: CharacterRulePolicyOutput['rollContributorEvidence']['initiative']
): CharacterRollMode {
  return resolveDnd5eRollMode(contributors).rollMode
}

type ResolvedContribution =
  CharacterRulePolicyOutput['modifierGroups'][number]['contributions'][number]

/** The roll contributor a grant's `contribution` adds to a save. */
function savingThrowContributor(
  contribution: ResolvedContribution,
  influence: string
): CharacterRollContributor {
  if (!contribution.source || !contribution.grantId || !contribution.domainKey)
    throw new Error('Scoped character saving throws require contributor provenance.')
  return {
    sourceId: contribution.sourceId,
    source: rollModeContributorSourceOfMechanicSource(contribution.source),
    grantId: contribution.grantId,
    domainKey: contribution.domainKey,
    influence
  }
}

/** The unscoped save plus the Character-wide grants scoped to `scoped`. */
function scopedSavingThrowRow(
  output: CharacterRulePolicyOutput,
  base: CharacterRulePolicyOutput['savingThrowDefinitions'][number],
  scoped: ScopedSavingThrow
) {
  const resolvedModifierGroups = new Map(
    output.modifierGroups.map((group) => [group.domainKey, group])
  )
  let modifier = base.modifier
  const scopedContributors: CharacterRollContributor[] = []
  for (const [domainKey, influence] of scoped.groups) {
    const group = resolvedModifierGroups.get(domainKey)
    if (!group) continue
    const contributions = group.contributions.filter((contribution) =>
      dnd5eModifierApplies(
        dnd5eFoldedModifierApplicability(output.grantFold, contribution),
        DND5E_CHARACTER_WIDE_TARGET
      )
    )
    if (influence === null) {
      modifier += contributions
        .filter((contribution) => contribution.state === 'APPLIED')
        .reduce((sum, contribution) => sum + contribution.value, 0)
      continue
    }
    for (const contribution of contributions)
      scopedContributors.push(savingThrowContributor(contribution, influence))
  }
  const contributors = canonicalizeRollContributors([...base.contributors, ...scopedContributors])
  return { modifier, rollMode: resolveRollMode(contributors), contributors }
}

/**
 * `base`, the save a Character rolls an ability with, plus the grants that hold only for a save to
 * keep Concentration and whose every condition this one meets (`concentrationSave`). No
 * Character-wide save holds them, so none is counted twice.
 */
export function withConcentrationSaveGrants(
  output: CharacterRulePolicyOutput,
  base: { modifier: number; contributors: readonly ReceiptD20ContributorDto[] },
  input: { abilityCode: string; concentrationSave: Dnd5eConcentrationSave }
) {
  const target = {
    ...DND5E_CHARACTER_WIDE_TARGET,
    concentrationSave: input.concentrationSave
  }
  let { modifier } = base
  const contributors: ReceiptD20ContributorDto[] = []
  for (const contribution of output.modifierGroups.flatMap((group) => group.contributions)) {
    const grant = output.grantFold.modifiers[contribution.acceptedModifierIndex ?? -1]
    if (
      grant?.valueDomainCode !== 'SAVING_THROW_MODIFIER' ||
      grant.domain.ability !== input.abilityCode ||
      grant.domain.conditionTypeId !== undefined ||
      dnd5eSaveRequiresSourceSight(grant) ||
      !hasConcentrationSaveRestriction(grant.deferredRequirements) ||
      !dnd5eModifierApplies(dnd5eAcceptedModifierApplicability(grant), target)
    )
      continue
    const influence = modifierRollInfluence(grant)
    if (influence !== null) contributors.push(savingThrowContributor(contribution, influence))
    else if (contribution.state === 'APPLIED') modifier += contribution.value
  }
  const merged = canonicalizeRollContributors([...base.contributors, ...contributors])
  return { modifier, rollMode: resolveDnd5eRollMode(merged).rollMode, contributors: merged }
}

function resolveRollModeRecord<T extends Record<string, readonly { influence: string }[]>>(
  contributors: T
): { [Key in keyof T]: CharacterRollMode } {
  return Object.fromEntries(
    Object.entries(contributors).map(([key, values]) => [
      key,
      resolveDnd5eRollMode(values).rollMode
    ])
  ) as { [Key in keyof T]: CharacterRollMode }
}

/**
 * System policy qualifies private contributors. Scalar modes emitted by the
 * transitional model contract are overwritten here and are never authoritative.
 */
export function resolveCharacterRulePolicyRollModes(
  output: CharacterRulePolicyOutput,
  vocabularySnapshot?: Pick<SystemVocabularySnapshot, 'document'>
): CharacterRulePolicyOutput {
  const contributors = output.rollContributorEvidence
  const savingThrowContributors = Object.fromEntries(
    Object.entries(contributors.savingThrows).map(([abilityId, values]) => [
      abilityId,
      canonicalizeRollContributors(values)
    ])
  ) as CharacterRulePolicyOutput['rollContributorEvidence']['savingThrows']
  const canonicalContributors = {
    ...contributors,
    savingThrows: savingThrowContributors
  }
  const rollModes = {
    initiative: resolveRollMode(canonicalContributors.initiative),
    abilityChecks: resolveRollModeRecord(canonicalContributors.abilityChecks),
    savingThrows: resolveRollModeRecord(canonicalContributors.savingThrows),
    skillChecks: resolveRollModeRecord(canonicalContributors.skillChecks),
    attacks: resolveRollModeRecord(canonicalContributors.attacks)
  }
  const derivedSavingThrows = output.derivedStats.savingThrows
  const abilityDefinitions = vocabularySnapshot?.document.abilities ?? []
  if (derivedSavingThrows.length > 0 && abilityDefinitions.length === 0) {
    throw new Error(
      'Character saving throws require a System vocabulary snapshot with ability definitions.'
    )
  }
  const savingThrowDefinitions: CharacterRulePolicyOutput['savingThrowDefinitions'] =
    derivedSavingThrows.map((savingThrow) => {
      const matches = abilityDefinitions.filter((ability) => ability.code === savingThrow.abilityId)
      if (matches.length !== 1) {
        throw new Error(
          `Character saving throw "${savingThrow.abilityId}" has no exact System ability definition.`
        )
      }
      const abilityDefinition = matches[0]!
      const rollMode = rollModes.savingThrows[savingThrow.abilityId]
      const savingThrowEvidence = canonicalContributors.savingThrows[savingThrow.abilityId]
      if (!rollMode || !savingThrowEvidence) {
        throw new Error(
          `Character saving throw "${savingThrow.abilityId}" lacks normalized roll evidence.`
        )
      }
      return {
        abilityDefinitionId: abilityDefinition.id,
        modifier: savingThrow.total.effective,
        rollMode,
        contributors: savingThrowEvidence
      }
    })
  for (const scoped of scopedSavingThrows(output)) {
    const base = savingThrowDefinitions.find(
      (savingThrow) =>
        abilityDefinitions.find((ability) => ability.id === savingThrow.abilityDefinitionId)
          ?.code === scoped.abilityId
    )
    if (!base) continue
    savingThrowDefinitions.push({
      abilityDefinitionId: base.abilityDefinitionId,
      conditionTypeId: scoped.conditionTypeId,
      ...scopedSavingThrowRow(output, base, scoped)
    })
  }
  const scopeKey = (savingThrow: (typeof savingThrowDefinitions)[number]) =>
    savingThrow.conditionTypeId ?? ''
  if (
    new Set(
      savingThrowDefinitions.map(
        (savingThrow) => `${savingThrow.abilityDefinitionId}:${scopeKey(savingThrow)}`
      )
    ).size !== savingThrowDefinitions.length
  ) {
    throw new Error(
      'Character saving throws must map to unique System ability and condition definitions.'
    )
  }
  return {
    ...output,
    rollContributorEvidence: canonicalContributors,
    rollModes,
    savingThrowDefinitions: savingThrowDefinitions.sort((left, right) =>
      left.abilityDefinitionId === right.abilityDefinitionId
        ? scopeKey(left).localeCompare(scopeKey(right))
        : left.abilityDefinitionId.localeCompare(right.abilityDefinitionId)
    )
  }
}
