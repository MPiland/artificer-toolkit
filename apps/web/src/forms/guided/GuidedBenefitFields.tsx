import { useEffect, useRef, useState } from 'react'
import { ActionIcon, Button, NumberInput, Select, Stack } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import type { SystemResponseDto } from '@artificer-toolkit/schema/api/systems'
import { EQUIPMENT_CATEGORY_CODE } from '@artificer-toolkit/shared/core'
import { getNodeRuntimeResolve } from '#app/data/nodeRuntime/queries'
import { findOption } from '#forms/utils/valueGuards'
import {
  SAVE_BONUS_PREFIX,
  type BenefitKind,
  type BenefitRow,
  type ProficiencyType
} from './guidedBenefits'
import { selectNodeOptions } from './guidedNodeOptions'
import { toSelectOption } from './guidedValues'
import * as styles from './guidedAuthoring.css'

const KIND_OPTIONS: readonly { value: BenefitKind; label: string; description: string }[] = [
  {
    value: 'PROFICIENCY',
    label: 'Proficiency',
    description: 'A skill, tool, language, weapon or armor'
  },
  { value: 'SENSE', label: 'Special sense', description: 'Such as darkvision' },
  { value: 'SPELL', label: 'Spell', description: 'One spell they can cast' },
  { value: 'BONUS', label: 'Bonus', description: 'To Armor Class, Hit Points or saving throws' }
]

const PROFICIENCY_OPTIONS: readonly { value: ProficiencyType; label: string }[] = [
  { value: 'SKILL', label: 'Skill' },
  { value: 'TOOL', label: 'Tool' },
  { value: 'LANGUAGE', label: 'Language' },
  { value: 'WEAPON', label: 'Weapon' },
  { value: 'ARMOR', label: 'Armor' }
]

type BenefitFieldsProps = {
  initialRows: readonly BenefitRow[]
  kinds: readonly BenefitKind[]
  getLabel: string
  system: NonNullable<SystemResponseDto>
  onChange: (rows: BenefitRow[]) => void
}

export function GuidedBenefitFields({
  initialRows,
  kinds,
  getLabel,
  system,
  onChange
}: BenefitFieldsProps) {
  // A holder with one kind of benefit starts on it instead of asking.
  const newRow = (): BenefitRow => ({
    id: crypto.randomUUID(),
    kind: kinds.length === 1 ? kinds[0] : undefined
  })
  const [rows, setRows] = useState<BenefitRow[]>(() =>
    initialRows.length ? [...initialRows] : [newRow()]
  )
  const [focusId, setFocusId] = useState<string | null>(null)
  const kindRefs = useRef<Record<string, HTMLInputElement | null>>({})

  useEffect(() => {
    if (!focusId) return
    const frame = requestAnimationFrame(() => kindRefs.current[focusId]?.focus())
    return () => cancelAnimationFrame(frame)
  }, [focusId])

  const commit = (next: BenefitRow[]) => {
    setRows(next)
    onChange(next)
  }

  const addRow = () => {
    const row = newRow()
    commit([...rows, row])
    setFocusId(row.id)
  }

  const removeRow = (index: number) => {
    const next = rows.filter((_, position) => position !== index)
    const rest = next.length ? next : [newRow()]
    commit(rest)
    setFocusId(rest[Math.max(0, index - 1)]?.id ?? null)
  }

  return (
    <Stack gap='md'>
      {rows.map((row, index) => (
        <div
          key={row.id}
          className={styles.benefitRow}
          role='group'
          aria-label={`Benefit ${index + 1}`}
        >
          <Select
            ref={(element) => {
              kindRefs.current[row.id] = element
            }}
            label={getLabel}
            placeholder='Choose one'
            data={KIND_OPTIONS.filter((option) => kinds.includes(option.value))}
            allowDeselect={false}
            value={row.kind ?? null}
            renderOption={({ option }) => (
              <span className={styles.choiceCopy}>
                <span>{option.label}</span>
                <span className={styles.choiceDescription}>
                  {KIND_OPTIONS.find((item) => item.value === option.value)?.description}
                </span>
              </span>
            )}
            onChange={(value) => {
              const kind = findOption(kinds, value)
              if (!kind || kind === row.kind) return
              const amount = kind === 'SENSE' ? 60 : kind === 'BONUS' ? 1 : undefined
              commit(rows.map((item) => (item.id === row.id ? { id: row.id, kind, amount } : item)))
            }}
          />
          <BenefitDetailFields
            row={row}
            system={system}
            onChange={(next) => commit(rows.map((item) => (item.id === row.id ? next : item)))}
          />
          {rows.length > 1 || row.kind ? (
            <ActionIcon
              className={styles.benefitRemove}
              variant='subtle'
              color='gray'
              size={44}
              aria-label={`Remove benefit ${index + 1}`}
              onClick={() => removeRow(index)}
            >
              <X size={18} aria-hidden />
            </ActionIcon>
          ) : null}
        </div>
      ))}
      <Button type='button' variant='subtle' className={styles.textAction} onClick={addRow}>
        Add another benefit
      </Button>
    </Stack>
  )
}

function BenefitDetailFields({
  row,
  system,
  onChange
}: {
  row: BenefitRow
  system: NonNullable<SystemResponseDto>
  onChange: (row: BenefitRow) => void
}) {
  const category =
    row.proficiencyType === 'TOOL' ||
    row.proficiencyType === 'WEAPON' ||
    row.proficiencyType === 'ARMOR'
      ? EQUIPMENT_CATEGORY_CODE[row.proficiencyType]
      : undefined
  const isSpell = row.kind === 'SPELL'
  // Spells and equipment are catalogues, so they resolve on demand; the rest ship with the System.
  const resolved = useQuery({
    ...getNodeRuntimeResolve(
      isSpell
        ? {
            mapId: 'spellGrant',
            systemId: system.id,
            values: {
              selectionKind: 'GRANTED',
              scalingKind: 'NONE',
              authoringModeKind: 'SELECTED'
            }
          }
        : {
            mapId: 'startingEquipmentItem',
            systemId: system.id,
            values: {
              startingEquipmentKind: 'EQUIPMENT',
              authoringModeKind: 'SELECTED',
              category
            }
          },
      isSpell || Boolean(category)
    ),
    select: selectNodeOptions(isSpell ? 'spellIds' : 'equipmentIds')
  })
  const resolvedProps = {
    data: resolved.data?.map(({ label, value }) => ({ label, value })) ?? [],
    disabled: resolved.isPending,
    error: resolved.isError ? 'These options could not be loaded.' : undefined,
    searchable: true
  }
  const targetProps = {
    allowDeselect: false,
    value: row.target ?? null,
    onChange: (value: string | null) => onChange({ ...row, target: value ?? undefined })
  }
  const amountProps = {
    allowDecimal: false,
    min: 1,
    value: row.amount ?? '',
    onChange: (value: string | number) =>
      onChange({ ...row, amount: typeof value === 'number' ? value : undefined })
  }

  switch (row.kind) {
    case 'PROFICIENCY':
      return (
        <>
          <Select
            label='What kind?'
            placeholder='Choose one'
            data={[...PROFICIENCY_OPTIONS]}
            allowDeselect={false}
            value={row.proficiencyType ?? null}
            onChange={(value) => {
              const proficiencyType = PROFICIENCY_OPTIONS.find(
                (option) => option.value === value
              )?.value
              if (proficiencyType && proficiencyType !== row.proficiencyType) {
                onChange({ ...row, proficiencyType, target: undefined })
              }
            }}
          />
          {category ? (
            <Select
              label='Which one?'
              placeholder='Choose one'
              {...resolvedProps}
              {...targetProps}
            />
          ) : (
            <Select
              label='Which one?'
              placeholder='Choose one'
              data={(row.proficiencyType === 'LANGUAGE' ? system.languages : system.skills).map(
                toSelectOption
              )}
              disabled={!row.proficiencyType}
              searchable
              {...targetProps}
            />
          )}
        </>
      )
    case 'SENSE':
      return (
        <>
          <Select
            label='Which sense?'
            placeholder='Choose one'
            data={system.senses.map(toSelectOption)}
            {...targetProps}
          />
          <NumberInput label='Range' suffix=' feet' step={5} {...amountProps} />
        </>
      )
    case 'SPELL':
      return (
        <Select
          className={styles.benefitWide}
          label='Which spell?'
          placeholder='Choose one'
          {...resolvedProps}
          {...targetProps}
        />
      )
    case 'BONUS':
      return (
        <>
          <Select
            label='Bonus to'
            placeholder='Choose one'
            data={[
              { value: 'ARMOR_CLASS', label: 'Armor Class' },
              { value: 'HIT_POINTS_MAX', label: 'Hit Points' },
              ...system.abilities.map(({ code, label }) => ({
                value: `${SAVE_BONUS_PREFIX}${code}`,
                label: `${label} saving throws`
              }))
            ]}
            {...targetProps}
          />
          <NumberInput label='How much?' prefix='+' {...amountProps} />
        </>
      )
    default:
      return null
  }
}
