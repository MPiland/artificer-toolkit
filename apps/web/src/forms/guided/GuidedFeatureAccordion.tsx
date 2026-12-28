import { useEffect, useRef, useState } from 'react'
import { Accordion, Alert, Button, Group, Stack, Text } from '@mantine/core'
import type { SystemResponseDto } from '@artificer-toolkit/schema/api/systems'
import type { FeatureDto } from '@artificer-toolkit/schema/features/feature'
import { guidedFeatureSummary, type GuidedFeatureHolder } from './guidedFeature'
import { GuidedFeatureFields } from './GuidedFeatureFields'
import * as styles from './guidedAuthoring.css'

type GuidedFeatureAccordionProps = {
  features: readonly FeatureDto[]
  onChange: (features: FeatureDto[]) => void
  showAvailableLevel?: boolean
  label?: string
  holder?: GuidedFeatureHolder
  /** Switches to Advanced with the same draft. */
  onAdvanced: (() => void) | undefined
  system: NonNullable<SystemResponseDto>
}

export function GuidedFeatureAccordion({
  features,
  label = 'Features',
  holder = 'character',
  onAdvanced,
  onChange,
  showAvailableLevel = false,
  system
}: GuidedFeatureAccordionProps) {
  const [openId, setOpenId] = useState<string | null>(features[0]?.id ?? null)
  const nameRefs = useRef<Record<string, HTMLInputElement | null>>({})

  useEffect(() => {
    if (!openId) return
    const frame = requestAnimationFrame(() => nameRefs.current[openId]?.focus())
    return () => cancelAnimationFrame(frame)
  }, [openId])

  const updateFeature = (id: string, patch: Partial<FeatureDto>) => {
    onChange(features.map((feature) => (feature.id === id ? { ...feature, ...patch } : feature)))
  }

  const addFeature = () => {
    const feature: FeatureDto = {
      id: crypto.randomUUID(),
      label: '',
      description: '',
      section: 'TRAIT',
      order: features.length + 1
    }
    onChange([...features, feature])
    setOpenId(feature.id)
  }

  const removeFeature = (id: string) => {
    const next = features
      .filter((feature) => feature.id !== id)
      .map((feature, index) => ({ ...feature, order: index + 1 }))
    onChange(next)
    setOpenId(next[0]?.id ?? null)
  }

  return (
    <Stack gap='md'>
      <Group justify='space-between' align='center'>
        <Text fw={600}>{label}</Text>
        <Button type='button' variant='light' onClick={addFeature}>
          Add feature
        </Button>
      </Group>

      {features.length === 0 ? (
        <Alert color='gray'>
          Add a feature when this item needs a named trait, action, or benefit.
        </Alert>
      ) : (
        <Accordion value={openId} onChange={setOpenId} variant='separated' chevronPosition='left'>
          {features.map((feature) => (
            <Accordion.Item key={feature.id} value={feature.id}>
              <Accordion.Control>
                <div className={styles.featureSummary}>
                  <Text fw={600}>{feature.label.trim() || 'Untitled feature'}</Text>
                  <Text size='sm' c='dimmed'>
                    {showAvailableLevel && feature.availableAtLevel
                      ? `Level ${feature.availableAtLevel} · `
                      : ''}
                    {guidedFeatureSummary(feature, holder)}
                  </Text>
                </div>
              </Accordion.Control>
              <Accordion.Panel>
                <Stack gap='md'>
                  <GuidedFeatureFields
                    feature={feature}
                    holder={holder}
                    showAvailableLevel={showAvailableLevel}
                    system={system}
                    nameRef={(element) => {
                      nameRefs.current[feature.id] = element
                    }}
                    onChange={(patch) => updateFeature(feature.id, patch)}
                  />
                  <Group justify='flex-end'>
                    <Button
                      type='button'
                      color='red'
                      variant='light'
                      onClick={() => removeFeature(feature.id)}
                    >
                      Remove feature
                    </Button>
                  </Group>
                </Stack>
              </Accordion.Panel>
            </Accordion.Item>
          ))}
        </Accordion>
      )}

      {onAdvanced ? (
        <div className={styles.featureFooter}>
          <span>Need something this doesn't cover? Your work comes with you.</span>
          <Button type='button' variant='subtle' className={styles.textAction} onClick={onAdvanced}>
            Open in Advanced
          </Button>
        </div>
      ) : null}
    </Stack>
  )
}
