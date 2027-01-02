import { Text, VisuallyHidden } from '@mantine/core'
import { useId } from 'react'
import type {
  CharacterBuilderChosenGrantChoiceViewDto,
  CharacterBuilderProficiencyGroupViewDto
} from '@artificer-toolkit/schema/api/characters'
import type { CharacterFormValues } from '../core/characterBuilder.types'
import { CharacterChosenGrantChoices } from './CharacterChosenGrantChoices'
import { choiceAnchor } from './choiceAnchor'
import * as styles from './characterChoices.css'

export function CharacterProficiencyGroups({
  allChoices,
  grantChoices,
  groups,
  onChange,
  readOnly,
  selections
}: {
  allChoices: CharacterBuilderChosenGrantChoiceViewDto[]
  grantChoices: CharacterBuilderChosenGrantChoiceViewDto[]
  groups: CharacterBuilderProficiencyGroupViewDto[]
  onChange: (selections: CharacterFormValues['intent']['chosenGrantSelections']) => void
  readOnly: boolean
  selections: CharacterFormValues['intent']['chosenGrantSelections']
}) {
  const idPrefix = useId()

  if (!groups.length) return null

  return (
    <section className={styles.grantSummaryCard} aria-label='Proficiencies'>
      <Text fw={700}>Proficiencies</Text>
      {groups.map((group) => {
        const choices = grantChoices.filter((choice) => group.choiceIds.includes(choice.id))

        return (
          <div
            key={group.category}
            className={styles.proficiencyRow}
            role='group'
            aria-labelledby={`${idPrefix}-${group.category}`}
            {...choiceAnchor(group.id)}
          >
            <Text id={`${idPrefix}-${group.category}`} fw={600} size='sm'>
              {group.label}
            </Text>
            <div className={styles.proficiencyContent}>
              {group.granted.length ? (
                <Text size='sm'>{group.granted.map(({ label }) => label).join(', ')}</Text>
              ) : null}
              {group.choiceInstructions.map((instruction) => (
                <Text key={instruction.label} size='sm'>
                  {instruction.label}
                  {instruction.required ? (
                    <>
                      <span aria-hidden='true' className={styles.requiredMark}>
                        {' *'}
                      </span>
                      <VisuallyHidden> Required</VisuallyHidden>
                    </>
                  ) : null}
                </Text>
              ))}
              <CharacterChosenGrantChoices
                allChoices={allChoices}
                choices={choices}
                presentation='controls'
                selections={selections}
                readOnly={readOnly}
                showControlLabels={false}
                onChange={onChange}
              />
            </div>
          </div>
        )
      })}
    </section>
  )
}
