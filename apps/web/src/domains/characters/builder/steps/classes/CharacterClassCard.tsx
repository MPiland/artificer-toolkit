import { useState, type ReactNode } from 'react'
import { ActionIcon, Group, NumberInput, Tabs, Tooltip } from '@mantine/core'
import { IconReplace, IconTrash } from '@tabler/icons-react'
import { choiceAnchor } from '../../choices/choiceAnchor'
import * as styles from './characterClasses.css'

type ClassCardTab = 'features' | 'spells'

export function CharacterClassCard({
  choiceId,
  featureContent,
  label,
  level,
  onChangeClass,
  onLevelChange,
  onRemove,
  readOnly,
  requestedTab,
  spellContent
}: {
  choiceId: string
  featureContent: ReactNode
  label: string
  level: number
  onChangeClass: () => void
  onLevelChange: (level: number | string) => void
  onRemove: () => void
  readOnly: boolean
  /** The tab holding the choice the player asked to open. */
  requestedTab?: ClassCardTab
  spellContent?: ReactNode
}) {
  const [tab, setTab] = useState<ClassCardTab>('features')
  if (requestedTab && requestedTab !== tab) setTab(requestedTab)

  return (
    <section className={styles.classSection}>
      <div className={styles.classHeader} {...choiceAnchor(choiceId)}>
        <div className={styles.classIdentity}>
          <h3 className={styles.classTitle}>{label}</h3>
          <span className={styles.classLevelLabel}>Level</span>
          <NumberInput
            allowDecimal={false}
            className={styles.classLevelField}
            hideControls
            aria-label={`${label} level`}
            size='xs'
            min={1}
            max={20}
            value={level}
            disabled={readOnly}
            onChange={onLevelChange}
          />
        </div>
        {!readOnly ? (
          <Group gap='xs'>
            <Tooltip label='Change class'>
              <ActionIcon
                aria-label={`Change class: ${label}`}
                type='button'
                variant='default'
                onClick={onChangeClass}
              >
                <IconReplace aria-hidden size={17} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label='Remove class'>
              <ActionIcon
                aria-label={`Remove class: ${label}`}
                type='button'
                variant='subtle'
                color='red'
                onClick={onRemove}
              >
                <IconTrash aria-hidden size={17} />
              </ActionIcon>
            </Tooltip>
          </Group>
        ) : null}
      </div>
      {spellContent ? (
        <Tabs value={tab} onChange={(value) => setTab(value === 'spells' ? 'spells' : 'features')}>
          <Tabs.List>
            <Tabs.Tab value='features'>Features</Tabs.Tab>
            <Tabs.Tab value='spells'>Spells</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value='features' pt='sm'>
            {featureContent}
          </Tabs.Panel>
          <Tabs.Panel value='spells' pt='sm'>
            {spellContent}
          </Tabs.Panel>
        </Tabs>
      ) : (
        featureContent
      )}
    </section>
  )
}
