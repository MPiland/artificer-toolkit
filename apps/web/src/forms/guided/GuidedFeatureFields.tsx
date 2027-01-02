import { useEffect, useId, useRef, useState } from 'react'
import { Alert, Button, Group, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core'
import { Check, Gift, Zap, type LucideIcon } from 'lucide-react'
import type { SystemResponseDto } from '@artificer-toolkit/schema/api/systems'
import type { FeatureDto } from '@artificer-toolkit/schema/features/feature'
import { FEATURE_SECTION_OPTIONS } from '@artificer-toolkit/shared/core'
import { readBenefitRows, writeBenefitRows, type BenefitRow } from './guidedBenefits'
import {
  GUIDED_FEATURE_HOLDERS,
  GUIDED_USAGE_OPTIONS,
  guidedUsage,
  hasAdvancedEffects,
  hasAdvancedMechanics,
  hasGuidedPlay,
  withoutGuidedPlay,
  type GuidedFeatureHolder
} from './guidedFeature'
import { GuidedBenefitFields } from './GuidedBenefitFields'
import { GuidedChargeFields } from './GuidedChargeFields'
import { GuidedSimpleEffectComposer } from './GuidedSimpleEffectComposer'
import * as styles from './guidedAuthoring.css'
import { findOption } from '#forms/utils/valueGuards'
import RichTextEditor from '#ui/primitives/RichTextEditor'

const USAGE_VALUES = GUIDED_USAGE_OPTIONS.map((option) => option.value)

type CardId = 'gives' | 'play'

type GuidedFeatureFieldsProps = {
  feature: FeatureDto
  holder: GuidedFeatureHolder
  showAvailableLevel: boolean
  system: NonNullable<SystemResponseDto>
  nameRef: (element: HTMLInputElement | null) => void
  onChange: (patch: Partial<FeatureDto>) => void
}

/** One feature: its description, then only the fields of the cards the author turns on. */
export function GuidedFeatureFields({
  feature,
  holder,
  showAvailableLevel,
  system,
  nameRef,
  onChange
}: GuidedFeatureFieldsProps) {
  const copy = GUIDED_FEATURE_HOLDERS[holder]
  const rows = readBenefitRows(feature.grants, copy.benefitKinds)
  const [open, setOpen] = useState<Record<CardId, boolean>>(() => ({
    gives: rows.length > 0,
    play: copy.play !== undefined && hasGuidedPlay(feature)
  }))
  const [confirming, setConfirming] = useState<CardId | null>(null)
  const [focusTarget, setFocusTarget] = useState<CardId | null>(null)
  const cardRefs = useRef<Record<CardId, HTMLButtonElement | null>>({ gives: null, play: null })
  const sectionRefs = useRef<Record<CardId, HTMLDivElement | null>>({ gives: null, play: null })
  const keepRef = useRef<HTMLButtonElement | null>(null)
  const questionId = useId()

  useEffect(() => {
    if (!focusTarget) return
    const frame = requestAnimationFrame(() => {
      sectionRefs.current[focusTarget]
        ?.querySelector<HTMLElement>('input:not([type="hidden"]):not(:disabled), button')
        ?.focus()
      setFocusTarget(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [focusTarget])

  useEffect(() => {
    if (confirming) keepRef.current?.focus()
  }, [confirming])

  const setCard = (card: CardId, on: boolean) => {
    setOpen((current) => ({ ...current, [card]: on }))
  }

  const removeCard = (card: CardId) => {
    onChange(
      card === 'gives'
        ? { grants: writeBenefitRows(feature.grants, [], copy.benefitKinds) }
        : withoutGuidedPlay(feature)
    )
    setCard(card, false)
    setConfirming(null)
    cardRefs.current[card]?.focus()
  }

  const toggle = (card: CardId) => {
    if (!open[card]) {
      setCard(card, true)
      setFocusTarget(card)
      return
    }
    const holdsEntries = card === 'gives' ? rows.length > 0 : hasGuidedPlay(feature)
    if (holdsEntries) setConfirming(card)
    else setCard(card, false)
  }

  const renderCard = (card: CardId, Icon: LucideIcon, title: string, description: string) => (
    <Button
      ref={(element) => {
        cardRefs.current[card] = element
      }}
      type='button'
      variant='default'
      justify='flex-start'
      className={styles.outcomeButton}
      aria-pressed={open[card]}
      data-selected={open[card]}
      leftSection={<Icon className={styles.choiceIcon} size={22} aria-hidden />}
      rightSection={
        open[card] ? <Check className={styles.choiceIcon} size={18} aria-hidden /> : null
      }
      onClick={() => toggle(card)}
    >
      <span className={styles.choiceCopy}>
        <span className={styles.choiceTitle}>{title}</span>
        <span className={styles.choiceDescription}>{description}</span>
      </span>
    </Button>
  )

  const usage = guidedUsage(feature.section)
  const advancedSection = feature.section && !usage ? feature.section : undefined

  return (
    <Stack gap='md'>
      <TextInput
        ref={nameRef}
        label='Feature name'
        placeholder='A short name players can scan'
        required
        value={feature.label}
        onChange={(event) => onChange({ label: event.currentTarget.value })}
      />
      <RichTextEditor
        label='What does it do?'
        name={`feature-${feature.id}-description`}
        placeholder='Describe it the way you would read it at the table.'
        value={feature.description}
        onChange={(description) => onChange({ description })}
      />
      {showAvailableLevel ? (
        <NumberInput
          label='Available at level'
          min={1}
          max={20}
          value={feature.availableAtLevel ?? ''}
          onChange={(value) =>
            onChange({ availableAtLevel: typeof value === 'number' ? value : undefined })
          }
        />
      ) : null}

      {copy.gives || copy.play ? (
        <>
          <div>
            <Text id={questionId} fw={600}>
              {copy.question}
            </Text>
            <Text size='sm' c='dimmed'>
              Skip this if the description says it all.
            </Text>
          </div>
          <div className={styles.choiceGrid} role='group' aria-labelledby={questionId}>
            {copy.gives
              ? renderCard('gives', Gift, copy.gives.title, copy.gives.description)
              : null}
            {copy.play ? renderCard('play', Zap, copy.play.title, copy.play.description) : null}
          </div>
        </>
      ) : null}

      {confirming ? (
        <Alert
          color='red'
          title={
            confirming === 'gives' ? 'Remove what it gives?' : 'Remove how it is used in play?'
          }
        >
          <Stack gap='sm'>
            <Text size='sm'>Turning this off removes what you entered for it.</Text>
            <Group gap='xs'>
              <Button type='button' color='red' onClick={() => removeCard(confirming)}>
                Remove
              </Button>
              <Button
                ref={keepRef}
                type='button'
                variant='default'
                onClick={() => {
                  cardRefs.current[confirming]?.focus()
                  setConfirming(null)
                }}
              >
                Keep
              </Button>
            </Group>
          </Stack>
        </Alert>
      ) : null}

      {open.gives ? (
        <div
          ref={(element) => {
            sectionRefs.current.gives = element
          }}
          className={styles.cardFields}
        >
          <GuidedBenefitFields
            initialRows={rows}
            kinds={copy.benefitKinds}
            getLabel={copy.getLabel}
            system={system}
            onChange={(next: BenefitRow[]) =>
              onChange({ grants: writeBenefitRows(feature.grants, next, copy.benefitKinds) })
            }
          />
        </div>
      ) : null}

      {open.play ? (
        <div
          ref={(element) => {
            sectionRefs.current.play = element
          }}
          className={styles.cardFields}
        >
          {hasAdvancedEffects(feature) ? (
            <Alert color='blue' title='Effects are edited in Advanced'>
              This feature has effects Guided cannot show. They stay as they are.
            </Alert>
          ) : (
            <GuidedSimpleEffectComposer
              presentation='select'
              effects={feature.effects ?? []}
              system={system}
              onChange={(effects) => onChange({ effects })}
            />
          )}
          <div className={styles.fields}>
            <Select
              label='What does it take to use?'
              data={
                advancedSection
                  ? FEATURE_SECTION_OPTIONS.filter((option) => option.code === advancedSection).map(
                      (option) => ({ value: option.code, label: option.label })
                    )
                  : [...GUIDED_USAGE_OPTIONS]
              }
              disabled={Boolean(advancedSection)}
              allowDeselect={false}
              value={feature.section ?? null}
              onChange={(value) => {
                const section = findOption(USAGE_VALUES, value)
                if (section) onChange({ section })
              }}
            />
            <GuidedChargeFields
              charges={feature.charges}
              subject='feature'
              onChange={(charges) => onChange({ charges })}
            />
          </div>
        </div>
      ) : null}

      {hasAdvancedMechanics(feature, holder) ? (
        <Alert color='blue' title='Some of this feature is edited in Advanced'>
          Guided keeps those parts as they are.
        </Alert>
      ) : null}
    </Stack>
  )
}
