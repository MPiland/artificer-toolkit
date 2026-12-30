import type {
  AuthoredPublicationDocument,
  AuthoredStoredCompilation,
  AuthoredUnautomatedEffect
} from '@artificer-toolkit/schema/api/authoredPublication'
import { encounterRunActorStateSchema } from '@artificer-toolkit/schema/projections/encounterRunState'
import type { SystemVocabularySnapshot } from '@artificer-toolkit/schema/projections/systemVocabulary'
import { checksumRuleDocument } from '@artificer-toolkit/shared/rules'
import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'
import {
  indexCompiledSubjectMechanics,
  type CompiledEquipment,
  type CompiledEquipmentVariant,
  type CompiledSpell,
  type CompiledSubjectMechanicsNode
} from '@artificer-toolkit/shared/subjects/compilers'

import {
  hydrateStoredCompilation,
  type CompiledProjectionOf
} from './authoredPublicationHydrate.js'
import { appendCharacterSourceActions } from './character/characterActionRuleFacts.js'
import { buildCharacterSpellCastActions } from './character/characterSpellCastActions.js'
import { discoverCharacterActionCapabilities } from './characterActionCapabilityDiscovery.js'
import { CharacterRuleActionUnsupportedCompilationError } from './characterRuleActionSystemAdapter.js'
import { compileCharacterActionEntryPoints } from './encounterActionEntryPointCompiler.js'
import { systemAbilityDefinitions } from './encounterActionSources.js'
import { pinCreatureEquipmentSources } from './encounterCreatureEquipmentSources.js'
import {
  compilePassiveZone,
  discoverEncounterFeatureActions
} from './encounterFeatureActionCapabilityDiscoveryRegistry.js'
import { characterRuleActionSystemAdapterRegistry } from './platformEncounterPolicy.js'
import { attackRestrictionCapabilityRegistry } from './platformPolicyModules.js'
import { compileInstalledCreatureRuleFacts } from './platformRulesRuntime.js'
import { isActivatedEffect } from './spellCastCandidates.js'
import { compileStandingEffect } from './standingEffectPlans.js'

type EffectNode = Extract<CompiledSubjectMechanicsNode, { kind: 'COMPILED_EFFECT_GROUP' }>
type SourceActions = Parameters<typeof appendCharacterSourceActions>[0]
type ActionSources = NonNullable<SourceActions['passiveZones']>
type SystemBindings = {
  gameSystemId: string
  conditionDefinitionIds: string[]
  abilityDefinitions: { id: string; code: string }[]
}

/** A published Equipment version a Creature loadout binds, as an Encounter pins it. */
export type AuthoredEffectAutomationEquipment = ReadonlyMap<
  string,
  { checksum: string; version: number; versionId: string; compilation: AuthoredStoredCompilation }
>

export type AuthoredEffectAutomation = {
  /** The Effects an Encounter cannot run, in authored order. */
  unautomatedEffects: AuthoredUnautomatedEffect[]
  /** Effects that could not be judged because the compiler failed in a way it does not expect. */
  failures: { effectId: string | null; error: unknown }[]
}

// A document being published is held by no Character and is in no Run, so the Run identities its
// stand-in actor needs are this one. It reaches no stored record: it only lets the Encounter's own
// compiler read the document as a held source.
const STAND_IN_RUN_ID = '00000000-0000-4000-8000-000000000001'
const STAND_IN_TIMESTAMP = '1970-01-01T00:00:00.000Z'

function labelsById(value: unknown, labels = new Map<string, string>()): Map<string, string> {
  if (Array.isArray(value)) for (const item of value) labelsById(item, labels)
  else if (typeof value === 'object' && value !== null) {
    const { id, label } = value as { id?: unknown; label?: unknown }
    if (typeof id === 'string' && typeof label === 'string' && label.trim()) labels.set(id, label)
    for (const item of Object.values(value)) labelsById(item, labels)
  }
  return labels
}

function authoredIds(value: unknown, ids = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const item of value) authoredIds(item, ids)
  else if (typeof value === 'object' && value !== null) {
    const { id } = value as { id?: unknown }
    if (typeof id === 'string') ids.add(id)
    for (const item of Object.values(value)) authoredIds(item, ids)
  }
  return ids
}

/**
 * Names each Effect the way its author finds it: by the Features and options that hold it, or by
 * the document when it sits at the root, numbered when its owner holds several.
 */
function effectNames(
  subject: AuthoredPublicationDocument,
  effects: readonly EffectNode[]
): Map<string, string> {
  const labels = labelsById(subject.document)
  const ownerOf = (node: EffectNode) => node.sourcePath[node.sourcePath.length - 2]!
  const names = new Map<string, string>()
  for (const node of effects) {
    const owners = node.sourcePath
      .slice(1, -1)
      .flatMap((id) => labels.get(id) ?? [])
      .join(': ')
    const siblings = effects.filter((other) => ownerOf(other) === ownerOf(node))
    const name = owners || subject.document.label
    names.set(
      node.effectId,
      siblings.length > 1 ? `${name} (effect ${siblings.indexOf(node) + 1})` : name
    )
  }
  return names
}

function sinks(): ActionSources {
  return { candidates: [], entryPoints: [] }
}

/** Whether the Encounter's compiler refuses the candidates of one routed Effect. */
function refusesRoutedEffect(
  bindings: SystemBindings,
  routed: { actions: ActionSources; passiveZones: ActionSources; standingEffects: ActionSources }
): boolean {
  const discover = (sources: ActionSources) =>
    discoverCharacterActionCapabilities({ ...bindings, ...sources })
  const unsupported = (compile: () => void) => {
    try {
      compile()
      return false
    } catch (error) {
      if (error instanceof CharacterRuleActionUnsupportedCompilationError) return true
      throw error
    }
  }
  const adapter = characterRuleActionSystemAdapterRegistry.require(bindings.gameSystemId)
  // The Sheet settles a spell-slot exchange, in and out of an Encounter, so the Encounter having
  // no action for one is not a refusal.
  const sheetSettled = new Set(
    routed.actions.candidates
      .filter(({ mechanicFacts }) =>
        mechanicFacts.outcomes.some(({ kind }) => kind === 'SPELL_SLOT_EXCHANGE')
      )
      .map(({ actionId }) => actionId)
  )
  return (
    compileCharacterActionEntryPoints({
      gameSystemId: bindings.gameSystemId,
      candidates: routed.actions.candidates,
      descriptors: discover(routed.actions)
    }).some((entry) => entry.compilation.kind === 'MANUAL' && !sheetSettled.has(entry.actionId)) ||
    discover(routed.passiveZones).some((capability) =>
      unsupported(() => compilePassiveZone(adapter, capability))
    ) ||
    discover(routed.standingEffects).some((capability) =>
      unsupported(() => compileStandingEffect(adapter, capability, ''))
    )
  )
}

/**
 * Routes one Effect of a Class, Race, Feat, Equipment or Vehicle document as the source a Character
 * holds, and reports whether the Encounter refuses it. An Effect the router keeps out of the
 * Encounter's actions, zones and standing effects has nothing to refuse.
 */
function characterSourceRefusal(
  subject: AuthoredPublicationDocument,
  compiled: unknown,
  ownerKinds: ReadonlyMap<string, string>,
  bindings: SystemBindings,
  node: EffectNode
): boolean {
  const rootId = subject.document.id
  const ownerId = node.sourcePath[node.sourcePath.length - 2]!
  const atRoot = ownerId === rootId
  const effect = node.compiledEffect
  const chargeId =
    effect.invocation.kind === 'PASSIVE' ? undefined : effect.invocation.resourceUse?.chargeId
  const routed = { actions: sinks(), passiveZones: sinks(), standingEffects: sinks() }
  // The charge an Effect spends is paid from a pool its holder has; a document on its own has none
  // yet, so each charge it names gets the one pool a holder of the document would bring.
  const pools = (chargeId === undefined ? [] : [chargeId]).map((id) => ({
    sequence: 0,
    poolId: `${rootId}:${id}`,
    resourceDefinitionId: rootId,
    chargeId: id,
    chargeCalculationId: rootId,
    baseResetKind: 'LONG_REST' as const
  }))
  const shared = {
    candidates: routed.actions.candidates,
    entryPoints: routed.actions.entryPoints,
    effects: [effect],
    label: subject.document.label,
    attackRestriction: attackRestrictionCapabilityRegistry.require(bindings.gameSystemId)
  }
  if (subject.subjectKind === 'EQUIPMENT') {
    const item = compiled as CompiledEquipment | CompiledEquipmentVariant
    const equipment = {
      itemInstanceId: rootId,
      equipmentId: rootId,
      parentEquipmentIds:
        item.category === 'VARIANT' ? [item.parentEquipmentId] : [...item.parentEquipmentIds],
      category: item.category,
      properties: [...(item.properties ?? [])],
      equipped: true,
      attuned: true,
      requiresAttunement: false,
      requiresEquipped: false,
      requiresAttuned: false,
      otherWeaponEquipped: false,
      consumedOnUse: item.attributes?.includes('CONSUMED_ON_USE') ?? false
    }
    const mechanicSource = {
      kind: 'EQUIPMENT_INSTANCE' as const,
      equipmentId: rootId,
      itemInstanceId: rootId
    }
    appendCharacterSourceActions({
      ...shared,
      source: { sourceId: ownerId, mechanicSource },
      mechanicsOwner: atRoot ? { kind: 'EQUIPMENT', id: rootId } : { kind: 'FEATURE', id: ownerId },
      activationSourceKind: atRoot ? 'ACTIVE_EQUIPMENT' : 'ACTIVE_SOURCE',
      equipment,
      resourcePoolCandidates: pools.map((pool) => ({
        ...pool,
        ownerKind: 'ITEM_INSTANCE',
        itemInstanceId: rootId,
        sourceId: null
      }))
    })
  } else {
    const sourceKind = atRoot
      ? ('FEAT' as const)
      : ownerKinds.get(ownerId) === 'FEATURE_OPTION'
        ? ('OPTION' as const)
        : ('FEATURE' as const)
    appendCharacterSourceActions({
      ...shared,
      source: {
        sourceId: ownerId,
        mechanicSource: {
          kind: 'AUTHORED',
          sourceKind,
          definitionId: ownerId,
          sourceInstanceId: ownerId
        }
      },
      mechanicsOwner: {
        kind: sourceKind === 'OPTION' ? 'FEATURE_OPTION' : sourceKind,
        id: ownerId
      },
      activationSourceKind: 'ACTIVE_SOURCE',
      equipment: null,
      resourcePoolCandidates: pools.map((pool) => ({
        ...pool,
        ownerKind: 'AUTHORED_GRANT',
        resourceGrantId: rootId,
        availableAtLevel: 1,
        activeSourceLevel: 1
      })),
      passiveZones: routed.passiveZones,
      standingEffects: routed.standingEffects,
      initiativeRestores: [],
      standingGrantedActions: []
    })
  }
  return refusesRoutedEffect(bindings, routed)
}

/**
 * The Spell's activated Effects no cast runs: the cast builder offers one action per castable
 * group, and the Encounter's compiler takes or refuses each.
 */
function spellRefusals(spell: CompiledSpell, bindings: SystemBindings): string[] {
  const candidateId = `CLASS:${spell.id}:${spell.id}:level:${spell.level}`
  const source = { spellId: spell.id, sourceKind: 'CLASS' as const, sourceInstanceId: spell.id }
  const cast = buildCharacterSpellCastActions({
    gameSystemId: bindings.gameSystemId,
    spellCastCandidates: [
      {
        sequence: 0,
        candidateId,
        spellId: spell.id,
        source,
        spellLevel: spell.level,
        castMode: 'SPELL_SLOT',
        castLevel: spell.level,
        baseEntry: true,
        resourceOwnerKey: null,
        slotPoolCode: null
      }
    ],
    spellAccessCandidates: [],
    castableCandidateIds: new Set([candidateId]),
    policyOutput: {
      grantFold: { modifiers: [] },
      derivedStats: { abilities: [] },
      resources: [],
      spellCastDecisions: [
        {
          candidateId,
          status: 'AVAILABLE',
          reasonCode: 'SPELL_SLOT_REMAINING',
          slotKey: `STANDARD:${spell.level}`
        }
      ],
      spellCastMechanics: [
        {
          sequence: 0,
          candidateId,
          spellId: spell.id,
          source,
          castLevel: spell.level,
          mechanics: (spell.effects ?? []).map((effect) => ({
            effectId: effect.id,
            trigger: effect.invocation.triggerCode,
            activation: null,
            rangeLabel: null,
            attackKind: null,
            attackDomain: null,
            attackAbility: null,
            attackBonus: null,
            attackRollMode: null,
            save: null,
            outcomes: []
          }))
        }
      ],
      spellSlots: {
        calculationId: 'slots',
        sourceClassIds: [],
        maxByLevel: [
          {
            spellLevel: spell.level,
            slotCount: 1,
            sourceIds: [],
            rawUsed: 0,
            effectiveUsed: 0,
            remaining: 1
          }
        ],
        slotPools: [],
        fusionStrategy: 'NONE'
      }
    },
    spellsById: new Map([[spell.id, spell]]),
    characterLevel: 1,
    firstSequence: 0
  })
  const run = new Set(
    compileCharacterActionEntryPoints({
      gameSystemId: bindings.gameSystemId,
      candidates: cast.candidates,
      descriptors: discoverCharacterActionCapabilities({ ...bindings, ...cast })
    })
      .filter((entry) => entry.compilation.kind === 'COMPILED')
      .map((entry) => entry.effectId)
  )
  return (spell.effects ?? [])
    .filter((effect) => isActivatedEffect(effect) && !run.has(effect.id))
    .map((effect) => effect.id)
}

/** The Creature's actions its Run would list unavailable, read as the actor a Blueprint pins. */
function creatureRefusals(
  creature: CreatureAuthored,
  vocabulary: SystemVocabularySnapshot,
  equipment: AuthoredEffectAutomationEquipment,
  bindings: SystemBindings
): string[] {
  const equipmentSources = pinCreatureEquipmentSources({ creature, equipment })
  const actor = encounterRunActorStateSchema.parse({
    id: STAND_IN_RUN_ID,
    encounterId: STAND_IN_RUN_ID,
    kind: 'CREATURE',
    label: creature.label,
    sourceId: creature.id,
    sourceRevision: 1,
    public: true,
    controllerUserIds: [],
    disposition: 'HOSTILE',
    initiative: null,
    manualOrder: null,
    form: null,
    absence: null,
    healthDisplay: null,
    systemId: creature.systemId,
    stableTieKey: STAND_IN_RUN_ID,
    gmNotes: null,
    sideId: STAND_IN_RUN_ID,
    currentHitPoints: creature.hitPoints,
    maxHitPoints: creature.hitPoints,
    tempHitPoints: 0,
    conditions: [],
    defeated: false,
    resources: {},
    snapshot: {
      kind: 'CREATURE',
      id: creature.id,
      label: creature.label,
      systemId: creature.systemId,
      sourceRevision: 1,
      sourceVersionId: STAND_IN_RUN_ID,
      sourceChecksum: checksumRuleDocument(creature),
      maxHitPoints: creature.hitPoints,
      payload: creature,
      ruleFacts: compileInstalledCreatureRuleFacts({ creature, vocabulary }),
      ...(equipmentSources.length > 0 ? { equipmentSources } : {})
    },
    createdAt: STAND_IN_TIMESTAMP,
    updatedAt: STAND_IN_TIMESTAMP
  })
  // No Run pins Spells for a document being published, so the Creature's granted casts are not judged.
  return discoverEncounterFeatureActions({
    actor,
    conditionDefinitionIds: bindings.conditionDefinitionIds,
    abilityDefinitions: bindings.abilityDefinitions,
    spells: new Map()
  }).unavailable.map(({ effectId }) => effectId)
}

/**
 * Which of a document's Effects an Encounter cannot run automatically, judged by the compiler the
 * Encounter runs them with: each Effect is read as the source a Character, cast or Run would hold,
 * so this holds no list of its own of what is supported. An Effect the author made a GM ruling
 * compiles, and an Effect the Encounter never reads as an action, zone or standing effect is not
 * judged. Never throws for one Effect: an unexpected compiler failure is returned to be logged.
 */
export function judgeAuthoredEffectAutomation(input: {
  subject: AuthoredPublicationDocument
  vocabulary: SystemVocabularySnapshot
  /** The compilation the publication stores for the document; nothing compiles here (D163). */
  compilation: AuthoredStoredCompilation
  /** The current Equipment of a Creature's loadout, by Equipment id. */
  creatureEquipment?: AuthoredEffectAutomationEquipment
}): AuthoredEffectAutomation {
  const { subject, vocabulary } = input
  const bindings: SystemBindings = {
    gameSystemId: subject.document.systemId,
    conditionDefinitionIds: vocabulary.document.conditionTypes.map((condition) => condition.id),
    abilityDefinitions: systemAbilityDefinitions(vocabulary.document)
  }
  const failures: AuthoredEffectAutomation['failures'] = []
  let compiled: CompiledProjectionOf[keyof CompiledProjectionOf]
  try {
    compiled = hydrateStoredCompilation(
      subject.subjectKind,
      { id: subject.document.id, checksum: input.compilation.authoredChecksum },
      input.compilation
    )
  } catch (error) {
    return { unautomatedEffects: [], failures: [{ effectId: null, error }] }
  }
  const mechanicsIndex = indexCompiledSubjectMechanics(subject.subjectKind, compiled)
  // A subrace or Equipment variant compiles with what its parents give it; only the Effects this
  // document authors are its author's to be told about.
  const authored = authoredIds(subject.document)
  const effects = mechanicsIndex.nodes
    .filter((node) => node.kind === 'COMPILED_EFFECT_GROUP')
    .filter((node) => authored.has(node.effectId))
  const judged = <Result>(effectId: string | null, fallback: Result, judge: () => Result) => {
    try {
      return judge()
    } catch (error) {
      failures.push({ effectId, error })
      return fallback
    }
  }
  const refusedIds = new Set(
    subject.subjectKind === 'SPELL'
      ? judged(null, [], () => spellRefusals(compiled as CompiledSpell, bindings))
      : subject.subjectKind === 'CREATURE'
        ? judged(null, [], () =>
            creatureRefusals(
              subject.document,
              vocabulary,
              input.creatureEquipment ?? new Map(),
              bindings
            )
          )
        : (() => {
            const ownerKinds = new Map(
              mechanicsIndex.nodes.flatMap((node) =>
                node.kind === 'UUID_COMPILED_SEMANTICS'
                  ? [[node.nodeId, node.nodeKind] as const]
                  : []
              )
            )
            return effects
              .filter((node) =>
                judged(node.effectId, false, () =>
                  characterSourceRefusal(subject, compiled, ownerKinds, bindings, node)
                )
              )
              .map((node) => node.effectId)
          })()
  )
  const names = effectNames(subject, effects)
  return {
    unautomatedEffects: effects
      .filter((node) => refusedIds.has(node.effectId))
      .map((node) => ({ effectId: node.effectId, label: names.get(node.effectId)! })),
    failures
  }
}
