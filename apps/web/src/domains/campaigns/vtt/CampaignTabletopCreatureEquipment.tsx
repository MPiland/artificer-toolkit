import { Button, Group, Select, Text } from '@mantine/core'
import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import type {
  EncounterCommandResultDto,
  EncounterGmProjectionDto,
  ReplaceCreatureEquipmentInputDto
} from '@artificer-toolkit/schema/api/encounters'
import {
  EQUIPMENT_SLOT_CODES,
  EQUIPMENT_SLOT_LABELS,
  type EquipmentSlotCode
} from '@artificer-toolkit/shared/core'
import { useContentCatalogue } from '#app/data/contentSnapshots/useContentCatalogue'
import { HelpIcon } from '#ui/primitives/HelpIcon'
import { AppSelect } from '#ui/primitives/Select'
import { CampaignTabletopCommandOutcome } from './CampaignTabletopCommandOutcome'
import { useWarnedCommand } from './useWarnedCommand'
import * as styles from './CampaignTabletopCreatureEquipment.css'

/** The GM's unapplied changes, laid over the loadout the room reports. */
type EquipmentDraft = {
  places: Readonly<Record<string, EquipmentSlotCode>>
  droppedEntryIds: readonly string[]
  added: readonly {
    key: string
    equipmentId: string
    label: string
    useState: EquipmentSlotCode
  }[]
}

const NO_CHANGES: EquipmentDraft = { places: {}, droppedEntryIds: [], added: [] }

/**
 * One Creature instance's items and where each sits (AUTHORING-17). The GM's changes go to the room
 * as one command; the room checks them and computes the armor class shown here.
 */
export function CampaignTabletopCreatureEquipment({
  actor,
  disabled,
  encounterId,
  encounterVersion,
  onReplace
}: {
  actor: Pick<
    EncounterGmProjectionDto['actors'][number],
    'id' | 'label' | 'systemId' | 'statBlock' | 'equipment'
  >
  disabled: boolean
  encounterId: string
  encounterVersion: number
  onReplace: (command: ReplaceCreatureEquipmentInputDto) => Promise<EncounterCommandResultDto>
}) {
  const panelId = useId()
  const [opened, setOpened] = useState(false)
  const [draft, setDraft] = useState(NO_CHANGES)
  const [search, setSearch] = useState('')
  const { submittingId, feedback, error, run, cancelConfirmation } = useWarnedCommand(actor.id)
  const catalogue = useContentCatalogue('EQUIPMENT', {
    enabled: opened,
    systemId: actor.systemId ?? undefined
  })

  const busy = disabled || submittingId !== null
  const changed = actor.equipment.flatMap(({ loadoutEntryId, equipmentId, useState: place }) => {
    const nextPlace = draft.places[loadoutEntryId] ?? place
    return nextPlace === place || draft.droppedEntryIds.includes(loadoutEntryId)
      ? []
      : [{ loadoutEntryId, equipmentId, useState: nextPlace }]
  })
  const droppedLoadoutEntryIds = actor.equipment
    .map(({ loadoutEntryId }) => loadoutEntryId)
    .filter((id) => draft.droppedEntryIds.includes(id))
  const unapplied = changed.length + droppedLoadoutEntryIds.length + draft.added.length > 0
  const armorClass = actor.statBlock?.armorClass ?? '—'

  function apply() {
    return run(
      actor.id,
      async () => {
        const result = await onReplace({
          type: 'REPLACE_CREATURE_EQUIPMENT',
          encounterId,
          commandId: crypto.randomUUID(),
          expectedVersion: encounterVersion,
          actorId: actor.id,
          changed,
          added: draft.added.map(({ equipmentId, useState: place }) => ({
            equipmentId,
            useState: place
          })),
          droppedLoadoutEntryIds
        })
        setDraft(NO_CHANGES)
        return result
      },
      { done: 'Equipment updated.', failed: 'The equipment could not be changed.' }
    )
  }

  function addItem(equipmentId: string | null) {
    const item = catalogue.items?.find(({ id }) => id === equipmentId)
    if (!item) return
    setSearch('')
    setDraft({
      ...draft,
      added: [
        ...draft.added,
        {
          key: crypto.randomUUID(),
          equipmentId: item.id,
          label: item.label,
          useState: 'CARRIED'
        }
      ]
    })
  }

  const placeSelect = (
    label: string,
    value: EquipmentSlotCode,
    onChange: (place: EquipmentSlotCode) => void
  ) => (
    <Select
      allowDeselect={false}
      aria-label={`Where ${actor.label} keeps ${label}`}
      classNames={{ input: styles.control }}
      comboboxProps={{ withinPortal: false }}
      data={EQUIPMENT_SLOT_CODES.map((code) => ({
        label: EQUIPMENT_SLOT_LABELS[code],
        value: code
      }))}
      disabled={busy}
      value={value}
      onChange={(place) => place && onChange(place)}
    />
  )

  return (
    <div className={styles.root}>
      <Button
        aria-controls={opened ? panelId : undefined}
        aria-expanded={opened}
        aria-label={`Equipment of ${actor.label}, Armor Class ${armorClass}`}
        className={styles.control}
        justify='space-between'
        rightSection={
          <ChevronDown
            aria-hidden
            className={styles.chevron}
            data-opened={opened || undefined}
            size={16}
          />
        }
        variant='default'
        onClick={() => setOpened(!opened)}
      >
        Equipment · AC {armorClass}
      </Button>
      {opened ? (
        <section aria-label={`Equipment of ${actor.label}`} className={styles.panel} id={panelId}>
          <Group gap='xs' justify='space-between'>
            <Text aria-live='polite' fw={600} size='sm'>
              Armor Class {armorClass}
            </Text>
            <HelpIcon label='creature equipment'>
              Changes affect only this creature in this encounter. Nothing changes until you choose
              Apply; the new Armor Class then shows here. An item that one of its attacks uses can
              be carried but not dropped.
            </HelpIcon>
          </Group>

          {actor.equipment.length + draft.added.length === 0 ? (
            <Text c='dimmed' size='sm'>
              This creature has no items.
            </Text>
          ) : (
            <ul className={styles.list}>
              {actor.equipment.map(({ loadoutEntryId, label, quantity, useState: place }) => {
                const dropped = draft.droppedEntryIds.includes(loadoutEntryId)
                return (
                  <li className={styles.item} key={loadoutEntryId}>
                    <Text className={dropped ? styles.droppedName : undefined} size='sm'>
                      {quantity > 1 ? `${label} ×${quantity}` : label}
                    </Text>
                    {dropped ? (
                      <Text c='dimmed' size='sm'>
                        Will be dropped
                      </Text>
                    ) : (
                      placeSelect(label, draft.places[loadoutEntryId] ?? place, (nextPlace) =>
                        setDraft({
                          ...draft,
                          places: { ...draft.places, [loadoutEntryId]: nextPlace }
                        })
                      )
                    )}
                    <Button
                      aria-label={`${dropped ? 'Keep' : 'Drop'} ${label}`}
                      className={styles.control}
                      disabled={busy}
                      px='xs'
                      variant='default'
                      onClick={() =>
                        setDraft({
                          ...draft,
                          droppedEntryIds: dropped
                            ? draft.droppedEntryIds.filter((id) => id !== loadoutEntryId)
                            : [...draft.droppedEntryIds, loadoutEntryId]
                        })
                      }
                    >
                      {dropped ? 'Keep' : 'Drop'}
                    </Button>
                  </li>
                )
              })}
              {draft.added.map(({ key, label, useState: place }) => (
                <li className={styles.item} key={key}>
                  <div>
                    <Text size='sm'>{label}</Text>
                    <Text c='dimmed' size='xs'>
                      New
                    </Text>
                  </div>
                  {placeSelect(label, place, (nextPlace) =>
                    setDraft({
                      ...draft,
                      added: draft.added.map((item) =>
                        item.key === key ? { ...item, useState: nextPlace } : item
                      )
                    })
                  )}
                  <Button
                    aria-label={`Remove ${label}`}
                    className={styles.control}
                    disabled={busy}
                    px='xs'
                    variant='default'
                    onClick={() =>
                      setDraft({
                        ...draft,
                        added: draft.added.filter((item) => item.key !== key)
                      })
                    }
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <AppSelect
            aria-label={`Add an item to ${actor.label}`}
            comboboxProps={{ withinPortal: false }}
            data={(catalogue.items ?? []).map(({ id, label }) => ({ label, value: id }))}
            disabled={busy || !catalogue.items}
            error={catalogue.isError ? 'The equipment list could not be loaded.' : undefined}
            limit={50}
            nothingFoundMessage='No matching equipment'
            placeholder={catalogue.isPending ? 'Loading equipment…' : 'Add an item'}
            searchValue={search}
            size='md'
            value={null}
            onChange={addItem}
            onSearchChange={setSearch}
          />

          <Group gap='xs' grow>
            <Button
              className={styles.control}
              disabled={busy || !unapplied}
              variant='default'
              onClick={() => setDraft(NO_CHANGES)}
            >
              Undo changes
            </Button>
            <Button
              className={styles.control}
              disabled={disabled || !unapplied}
              loading={submittingId !== null}
              onClick={() => void apply()}
            >
              Apply
            </Button>
          </Group>
          <CampaignTabletopCommandOutcome
            disabled={busy}
            error={error}
            feedback={feedback}
            warnings={null}
            onCancel={cancelConfirmation}
            onConfirm={() => undefined}
          />
        </section>
      ) : null}
    </div>
  )
}
