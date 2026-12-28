import { useEffect, useState } from 'react'
import { useSelector } from '@tanstack/react-form'
import {
  Alert,
  Button,
  Group,
  MultiSelect,
  NumberInput,
  Select,
  Stack,
  Text,
  TextInput
} from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import type { FeatureDto } from '@artificer-toolkit/schema/features/feature'
import type { ProficiencyGrantDto } from '@artificer-toolkit/schema/grants/proficiency'
import type { DetailDto } from '@artificer-toolkit/schema/shared'
import type { StartingEquipmentDto } from '@artificer-toolkit/schema/shared/startingEquipment'
import { EQUIPMENT_CATEGORY_CODE } from '@artificer-toolkit/shared/core'
import { getEquipmentOptions } from '#app/data/equipment/options'
import { getNodeRuntimeResolve } from '#app/data/nodeRuntime/queries'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import { withForm } from '#forms/app-form/AppForm'
import { GuidedAuthoringFrame } from '#forms/guided/GuidedAuthoringFrame'
import { AuthoringArtworkControl } from '#forms/AuthoringArtworkControl'
import type { GuidedDomainAuthoringProps } from '#forms/guided/guidedAuthoring.types'
import { GuidedFeatureAccordion } from '#forms/guided/GuidedFeatureAccordion'
import { selectNodeOptions } from '#forms/guided/guidedNodeOptions'
import { replaceGuidedProficiency } from '#forms/guided/guidedProficiencies'
import { GuidedSummaryRow } from '#forms/guided/GuidedSummaryRow'
import { createGuidedStartingEquipmentItem } from '#forms/guided/guidedStartingEquipment'
import { createEmptyStartingEquipment } from '#forms/rendering/startingEquipmentDefaults'
import { createEmptyDetail, getStartingEquipmentItems } from '../backgroundAuthoring.utils'
import * as styles from '#forms/guided/guidedAuthoring.css'
import RichTextEditor from '#ui/primitives/RichTextEditor'
import {
  EMPTY_GUIDED_FORM_VALUES,
  guidedField,
  readGuidedValues,
  toDetails,
  toFeatures,
  toSelectOption
} from '#forms/guided/guidedValues'
import {
  chosenContent,
  findGuidedGrant,
  getGuidedGearItems,
  grantedContent,
  hasAdvancedGear,
  hasAdvancedProficiencies,
  readGrantedIds,
  removeGuidedGearItem,
  setGuidedGearItem,
  type GuidedProficiencyKind
} from './guidedBackgroundContent'

const STEPS = ['Basics', 'Proficiencies', 'Starting gear', 'Features', 'Review'] as const

const PROFICIENCY_FIELDS = [
  { kind: 'SKILL', label: 'Skills', chosenLabel: 'Skills the player picks' },
  { kind: 'EQUIPMENT', label: 'Tools', chosenLabel: 'Tools the player picks' },
  { kind: 'LANGUAGE', label: 'Languages', chosenLabel: 'Languages the player picks' }
] as const

type SelectOptions = { label: string; value: string }[]

export const GuidedBackgroundAuthoring = withForm({
  defaultValues: EMPTY_GUIDED_FORM_VALUES,
  props: {} as GuidedDomainAuthoringProps,
  render: function RenderGuidedBackgroundAuthoring({
    form,
    onAdvanced,
    onStateChange,
    session,
    system
  }) {
    const [screen, setScreen] = useState(0)
    const values = useSelector(form.store, (state) => state.values)
    const draft = readGuidedValues('background', values)
    const label = draft.label ?? ''
    const details = toDetails(draft.details)
    const features = toFeatures(draft.features)
    const proficiencies = draft.proficiencies ?? []
    const equipment = draft.startingEquipment ?? createEmptyStartingEquipment()
    const tools = useQuery({
      ...getNodeRuntimeResolve(
        {
          mapId: 'startingEquipmentItem',
          systemId: session.systemId ?? '',
          values: {
            startingEquipmentKind: 'EQUIPMENT',
            authoringModeKind: 'SELECTED',
            category: EQUIPMENT_CATEGORY_CODE.TOOL
          }
        },
        Boolean(session.systemId)
      ),
      select: selectNodeOptions('equipmentIds')
    })
    const options: Record<GuidedProficiencyKind, SelectOptions> = {
      SKILL: system.skills.map(toSelectOption),
      EQUIPMENT: tools.data ?? [],
      LANGUAGE: system.languages.map(toSelectOption)
    }
    const toolIds = new Set(options.EQUIPMENT.map((option) => option.value))

    useEffect(() => {
      onStateChange({ isReview: screen === 4, showPreview: screen > 0 || Boolean(label) })
    }, [label, onStateChange, screen])

    const setFeatures = (next: FeatureDto[]) => {
      form.setFieldValue(guidedField('background', 'features'), next)
    }

    const setDetails = (next: DetailDto[]) => {
      form.setFieldValue(guidedField('background', 'details'), next)
    }

    const setProficiencies = (next: ProficiencyGrantDto[]) => {
      form.setFieldValue(guidedField('background', 'proficiencies'), next)
    }

    const setEquipment = (next: StartingEquipmentDto) => {
      form.setFieldValue(guidedField('background', 'startingEquipment'), next)
    }

    const canContinue = screen === 0 ? Boolean(label.trim()) : true
    const next = () => {
      if (!canContinue) return
      setScreen((current) => Math.min(STEPS.length - 1, current + 1))
    }

    return (
      <GuidedAuthoringFrame
        canContinue={canContinue}
        description={DESCRIPTIONS[screen]}
        domainLabel='Background'
        onAdvanced={onAdvanced}
        onBack={screen > 0 ? () => setScreen((current) => current - 1) : undefined}
        onNext={screen < STEPS.length - 1 ? next : undefined}
        stepIndex={screen}
        steps={STEPS}
        title={TITLES[screen]}
      >
        {screen === 0 ? (
          <Stack gap='lg'>
            {session.mode === 'edit' &&
            !tools.isLoading &&
            (hasAdvancedProficiencies(proficiencies, toolIds) || hasAdvancedGear(equipment)) ? (
              <Alert color='blue' title='Some details require Advanced'>
                This background has proficiency or equipment rules Guided can&apos;t show. They stay
                as they are. Edit them in Advanced.
              </Alert>
            ) : null}
            <div className={styles.identityRow}>
              <form.AppField name={guidedField('background', 'label')}>
                {(field) => (
                  <field.TextField
                    label='Background name'
                    placeholder='A background your table will remember'
                    required
                  />
                )}
              </form.AppField>
              <AuthoringArtworkControl />
            </div>
            <form.AppField name={guidedField('background', 'description')}>
              {(field) => (
                <field.RichTextField
                  label='Description'
                  placeholder='Describe the life this background represents.'
                />
              )}
            </form.AppField>
          </Stack>
        ) : null}

        {screen === 1 ? (
          <Stack gap='xl'>
            <ProficiencyEditor
              options={options}
              proficiencies={proficiencies}
              toolIds={toolIds}
              toolsStatus={
                !session.systemId
                  ? 'Select a System first'
                  : tools.isPending
                    ? 'Loading tools…'
                    : tools.isError
                      ? 'Tools unavailable'
                      : undefined
              }
              toolsFailed={tools.isError}
              onChange={setProficiencies}
            />
            <NotesEditor details={details} onChange={setDetails} />
          </Stack>
        ) : null}

        {screen === 2 ? (
          <StartingGearEditor
            equipment={equipment}
            onChange={setEquipment}
            systemId={session.systemId}
          />
        ) : null}

        {screen === 3 ? (
          <GuidedFeatureAccordion features={features} system={system} onChange={setFeatures} />
        ) : null}

        {screen === 4 ? (
          <Stack gap='md'>
            <Text fw={600}>{label || 'Untitled Background'}</Text>
            <dl className={styles.summary}>
              <GuidedSummaryRow
                label='Proficiencies'
                value={summarizeProficiencies(proficiencies, options, toolIds)}
              />
              <GuidedSummaryRow
                label='Notes'
                value={String(
                  details.filter((item) => item.label || item.description).length || 'None yet'
                )}
              />
              <GuidedSummaryRow
                label='Starting gear'
                value={String(getStartingEquipmentItems(equipment).length || 'None yet')}
              />
              <GuidedSummaryRow label='Features' value={String(features.length || 'None yet')} />
            </dl>
          </Stack>
        ) : null}
      </GuidedAuthoringFrame>
    )
  }
})

function ProficiencyEditor({
  options,
  proficiencies,
  toolIds,
  toolsStatus,
  toolsFailed,
  onChange
}: {
  options: Record<GuidedProficiencyKind, SelectOptions>
  proficiencies: ProficiencyGrantDto[]
  toolIds: ReadonlySet<string>
  toolsStatus?: string
  toolsFailed: boolean
  onChange: (next: ProficiencyGrantDto[]) => void
}) {
  return (
    <Stack gap='md'>
      <Group gap={4}>
        <Text size='sm'>Pick them, or let the player choose</Text>
        <HelpIcon label='player choice'>
          A number under &ldquo;the player picks&rdquo; lets the player choose that many of any
          skill, tool or language. Leave it empty for none.
        </HelpIcon>
      </Group>
      {PROFICIENCY_FIELDS.map(({ kind, label, chosenLabel }) => {
        const granted = findGuidedGrant(proficiencies, kind, 'GRANTED', toolIds)
        const chosen = findGuidedGrant(proficiencies, kind, 'CHOSEN', toolIds)
        const status = kind === 'EQUIPMENT' ? toolsStatus : undefined
        return (
          <div className={styles.identityFields} key={kind}>
            <MultiSelect
              data={options[kind]}
              disabled={Boolean(status)}
              label={label}
              placeholder={status ?? `Search ${label.toLowerCase()}`}
              searchable
              value={readGrantedIds(granted)}
              onChange={(ids) =>
                onChange(
                  replaceGuidedProficiency(proficiencies, granted, grantedContent(kind, ids))
                )
              }
            />
            <NumberInput
              allowDecimal={false}
              allowNegative={false}
              label={chosenLabel}
              min={0}
              placeholder='0'
              value={chosen?.selectionKind === 'CHOSEN' ? chosen.count : ''}
              onChange={(value) =>
                onChange(
                  replaceGuidedProficiency(
                    proficiencies,
                    chosen,
                    chosenContent(kind, typeof value === 'number' ? value : 0)
                  )
                )
              }
            />
          </div>
        )
      })}
      {toolsFailed ? (
        <Alert color='red' title='Tools unavailable'>
          Tools could not be loaded. Please try again later.
        </Alert>
      ) : null}
      {hasAdvancedProficiencies(proficiencies, toolIds) && !toolsStatus ? (
        <Alert color='blue'>
          More proficiencies are set in Advanced. They stay as they are. Edit them in Advanced.
        </Alert>
      ) : null}
    </Stack>
  )
}

function NotesEditor({
  details,
  onChange
}: {
  details: DetailDto[]
  onChange: (next: DetailDto[]) => void
}) {
  const update = (id: string, patch: Partial<DetailDto>) =>
    onChange(details.map((detail) => (detail.id === id ? { ...detail, ...patch } : detail)))

  return (
    <Stack gap='md'>
      <Group gap={4}>
        <Text fw={600}>Extra notes (description only)</Text>
        <HelpIcon label='extra notes'>
          Notes are text for readers. They grant nothing. Use the Features step for named traits or
          actions.
        </HelpIcon>
      </Group>
      {details.map((detail, index) => (
        <Stack aria-label={`Note ${index + 1}`} gap='xs' key={detail.id} role='group'>
          <Group align='flex-end' gap='sm' wrap='nowrap'>
            <TextInput
              flex={1}
              label='Note name'
              value={detail.label}
              onChange={(event) => update(detail.id, { label: event.currentTarget.value })}
            />
            <Button
              aria-label={`Remove note ${index + 1}`}
              color='red'
              mih={44}
              variant='subtle'
              onClick={() => onChange(details.filter((item) => item.id !== detail.id))}
            >
              Remove
            </Button>
          </Group>
          <RichTextEditor
            label='Note text'
            name={`background-note-${detail.id}-description`}
            value={detail.description}
            onChange={(description) => update(detail.id, { description })}
          />
        </Stack>
      ))}
      <Button
        mih={44}
        variant='default'
        w='fit-content'
        onClick={() =>
          onChange([
            ...details,
            createEmptyDetail(Math.max(0, ...details.map((detail) => detail.order)) + 1)
          ])
        }
      >
        Add note
      </Button>
    </Stack>
  )
}

function StartingGearEditor({
  equipment,
  onChange,
  systemId
}: {
  equipment: StartingEquipmentDto
  onChange: (next: StartingEquipmentDto) => void
  systemId?: string
}) {
  const equipmentOptions = useQuery(getEquipmentOptions(systemId))
  const items = getGuidedGearItems(equipment)
  const data = equipmentOptions.data ?? []
  const unavailable = !systemId || equipmentOptions.isPending || equipmentOptions.isError
  const placeholder = !systemId
    ? 'Select a System first'
    : equipmentOptions.isPending
      ? 'Loading equipment…'
      : equipmentOptions.isError
        ? 'Equipment unavailable'
        : 'Search equipment'
  const taken = new Set(items.flatMap((item) => item.equipmentIds ?? []))

  return (
    <Stack gap='md'>
      {items.map((item, index) => (
        <Group
          align='flex-end'
          aria-label={`Starting item ${index + 1}`}
          gap='sm'
          key={item.id}
          role='group'
        >
          <Select
            data={data}
            disabled={unavailable}
            flex='1 1 12rem'
            label='Starting item'
            placeholder={placeholder}
            searchable
            value={item.equipmentIds?.[0] ?? null}
            onChange={(value) =>
              onChange(
                setGuidedGearItem(equipment, {
                  ...item,
                  authoringModeKind: 'SELECTED',
                  equipmentIds: value ? [value] : []
                })
              )
            }
          />
          <NumberInput
            label='Quantity'
            min={1}
            value={item.quantity}
            w='6rem'
            onChange={(value) =>
              onChange(
                setGuidedGearItem(equipment, {
                  ...item,
                  quantity: typeof value === 'number' ? value : 1
                })
              )
            }
          />
          <Button
            aria-label={`Remove item ${index + 1}`}
            color='red'
            mih={44}
            variant='subtle'
            onClick={() => onChange(removeGuidedGearItem(equipment, item.id))}
          >
            Remove
          </Button>
        </Group>
      ))}
      <Select
        data={data.filter((option) => !taken.has(option.value))}
        disabled={unavailable}
        key={items.length}
        label={items.length ? 'Add another item' : 'Starting item'}
        placeholder={placeholder}
        searchable
        value={null}
        onChange={(value) => {
          if (!value) return
          onChange(
            setGuidedGearItem(equipment, {
              ...createGuidedStartingEquipmentItem(items.length + 1),
              authoringModeKind: 'SELECTED',
              equipmentIds: [value]
            })
          )
        }}
      />
      {equipmentOptions.isError ? (
        <Alert color='red' title='Equipment unavailable'>
          Starting equipment could not be loaded. Please try again later.
        </Alert>
      ) : null}
      {hasAdvancedGear(equipment) ? (
        <Alert color='blue'>
          Additional starting-equipment choices are preserved. Edit them in Advanced.
        </Alert>
      ) : null}
    </Stack>
  )
}

/** The review line: what Guided can name, plus a flag for anything only Advanced shows. */
function summarizeProficiencies(
  proficiencies: ProficiencyGrantDto[],
  options: Record<GuidedProficiencyKind, SelectOptions>,
  toolIds: ReadonlySet<string>
) {
  const parts = PROFICIENCY_FIELDS.flatMap(({ kind, label }) => {
    const chosen = findGuidedGrant(proficiencies, kind, 'CHOSEN', toolIds)
    const names = readGrantedIds(findGuidedGrant(proficiencies, kind, 'GRANTED', toolIds)).map(
      (id) => options[kind].find((option) => option.value === id)?.label ?? id
    )
    return chosen?.selectionKind === 'CHOSEN'
      ? [...names, `${label} the player picks: ${chosen.count}`]
      : names
  })
  if (hasAdvancedProficiencies(proficiencies, toolIds)) parts.push('more set in Advanced')
  return parts.join(', ') || 'None yet'
}

const TITLES = [
  'Name your background',
  'Choose proficiencies',
  'Choose starting gear',
  'Add features',
  'Review your background'
] as const
const DESCRIPTIONS = [
  'Give this background a memorable identity.',
  'Pick what every character with this background is trained in.',
  'List the items every character gets.',
  'Add named traits or actions players can scan.',
  'Check the essentials before saving.'
] as const
