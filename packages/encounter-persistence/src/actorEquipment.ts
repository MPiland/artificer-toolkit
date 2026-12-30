import {
  encounterRunActorStateSchema,
  type EncounterRunActorState
} from '@artificer-toolkit/schema/projections/encounterRunState'
import { encounterCreatureEquipmentReplacementSchema } from '@artificer-toolkit/schema/projections/encounterCreatureEquipment'
import type { CreatureEquipmentLoadoutEntryDto } from '@artificer-toolkit/schema/subjects/creature'
import { AUTHORED_LIMITS } from '@artificer-toolkit/shared/utils/authoringLimits'
import {
  creatureLoadoutRefusal,
  parseCreatureArmorClassInputs,
  pinCreatureEquipmentSource,
  snapshotCreatureEquipmentItems
} from '@artificer-toolkit/rules-runtime/encounterCreatureEquipmentSources'
import {
  assertEncounterCreatureEquipmentLoadoutCapabilities,
  equipmentReplacementKeepsDamageTypes
} from '@artificer-toolkit/rules-runtime/encounterFeatureActionCapabilityDiscovery'
import type { EncounterExecuteInput } from '@artificer-toolkit/schema/api/encounters'
import { requireSnapshotIdentity } from '@artificer-toolkit/rules-runtime/encounterActorState'
import { readCreatureEquipmentRecords } from './creatureEquipmentRecords.js'
import { rejectDomain } from './domainRejections.js'
import type { EncounterPersistenceTransaction } from './ports.js'

/**
 * Applies the GM's changes to one Creature instance's loadout. An entry that keeps its Equipment
 * keeps its pin, so moving an item never changes the version its rules come from. The hands and
 * armor class are checked on the loadout the whole command leaves.
 */
export async function replaceActorEquipment(
  ctx: EncounterPersistenceTransaction,
  userId: string,
  actor: EncounterRunActorState,
  input: Extract<EncounterExecuteInput['command'], { type: 'REPLACE_CREATURE_EQUIPMENT' }>,
  updatedAt: string
) {
  if (
    actor.kind !== 'CREATURE' ||
    !actor.systemId ||
    !actor.sourceId ||
    actor.sourceRevision === null
  )
    throw new Error('Only a Creature with a frozen source can replace Equipment.')
  const items = snapshotCreatureEquipmentItems(actor)
  const itemById = new Map(items.map((item) => [item.entry.id, item]))
  const changedById = new Map(input.changed.map((change) => [change.loadoutEntryId, change]))
  const droppedIds = new Set(input.droppedLoadoutEntryIds)
  if ([...changedById.keys(), ...droppedIds].some((id) => !itemById.has(id)))
    throw new Error('Creature Equipment loadout entry was not found.')
  if (items.some(({ entry }) => droppedIds.has(entry.id) && entry.actionFeatureIds.length > 0))
    rejectDomain(
      'SOURCE_REQUIREMENTS_NOT_MET',
      'One of this creature’s attacks uses that item, so it can’t be dropped. Set it to Carried instead.'
    )

  const systemId = actor.systemId
  const addedEntries = input.added.map((added): CreatureEquipmentLoadoutEntryDto => ({
    id: crypto.randomUUID(),
    quantity: 1,
    attuned: false,
    actionFeatureIds: [],
    ...added
  }))
  const equipmentLoadoutOverride = [
    ...items.flatMap(({ entry }) => {
      const change = changedById.get(entry.id)
      if (droppedIds.has(entry.id)) return []
      return [
        change ? { ...entry, equipmentId: change.equipmentId, useState: change.useState } : entry
      ]
    }),
    ...addedEntries
  ]
  if (equipmentLoadoutOverride.length > AUTHORED_LIMITS.nestedCollectionItems)
    rejectDomain('LIMIT_REACHED', 'This creature can’t have any more items.')
  if (
    equipmentLoadoutOverride.some((entry) => entry.useState !== 'CARRIED' && entry.quantity !== 1)
  )
    rejectDomain(
      'SOURCE_REQUIREMENTS_NOT_MET',
      'A stack of items can only be carried, not held or worn.'
    )

  const keptPin = (entry: CreatureEquipmentLoadoutEntryDto) => {
    const source = itemById.get(entry.id)?.source
    if (source?.equipmentId !== entry.equipmentId) return null
    const { compiled: _compiled, ...pin } = source
    return pin
  }
  const equipment = await readCreatureEquipmentRecords(
    (id) => ctx.ports.readEncounterSource(userId, systemId, id, 'EQUIPMENT'),
    equipmentLoadoutOverride.flatMap((entry) => (keptPin(entry) ? [] : [entry.equipmentId]))
  )
  const equipmentSources = equipmentLoadoutOverride.map(
    (entry) => keptPin(entry) ?? pinCreatureEquipmentSource(entry, equipment)
  )
  const snapshot = requireSnapshotIdentity(actor)
  const refusal = creatureLoadoutRefusal(
    systemId,
    parseCreatureArmorClassInputs(snapshot.payload),
    equipmentLoadoutOverride,
    equipmentSources
  )
  if (refusal) rejectDomain('SOURCE_REQUIREMENTS_NOT_MET', refusal)

  const next = encounterRunActorStateSchema.parse({
    ...actor,
    snapshot: { ...snapshot, equipmentLoadoutOverride, equipmentSources },
    updatedAt
  })
  if (!keepsFeatureAttacks(next, itemById))
    rejectDomain(
      'SOURCE_REQUIREMENTS_NOT_MET',
      'Replacement Equipment is incompatible with the Creature Feature actions.'
    )
  if (
    new TextEncoder().encode(JSON.stringify(next.snapshot)).byteLength >
    AUTHORED_LIMITS.mutationPayloadBytes
  )
    rejectDomain('LIMIT_REACHED', 'This creature can’t have any more items.')

  const pins = new Map(
    equipmentSources.map(({ compilation: _compilation, ...pin }) => [pin.loadoutEntryId, pin])
  )
  return {
    actor: next,
    provenance: encounterCreatureEquipmentReplacementSchema.parse({
      actorId: actor.id,
      changed: input.changed.map((change) => pins.get(change.loadoutEntryId)),
      added: addedEntries.map((entry) => pins.get(entry.id)),
      droppedLoadoutEntryIds: input.droppedLoadoutEntryIds
    })
  }
}

/** Whether every Feature action still acts through its Equipment, with the same damage types. */
function keepsFeatureAttacks(
  next: EncounterRunActorState,
  before: ReadonlyMap<string, ReturnType<typeof snapshotCreatureEquipmentItems>[number]>
): boolean {
  try {
    assertEncounterCreatureEquipmentLoadoutCapabilities(next)
  } catch {
    return false
  }
  return snapshotCreatureEquipmentItems(next).every(({ entry, source }) => {
    const replaced = before.get(entry.id)?.source
    return (
      entry.actionFeatureIds.length === 0 ||
      (replaced !== undefined && equipmentReplacementKeepsDamageTypes(replaced, source))
    )
  })
}
