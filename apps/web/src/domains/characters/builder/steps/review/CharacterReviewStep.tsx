import { Text } from '@mantine/core'
import { withForm } from '#forms/app-form/AppForm'
import { CharacterChoiceLinks } from '../../choices/CharacterChoiceLinks'
import type { CharacterBuilderTarget } from '../../choices/CharacterStepLink'
import { characterBuilderSteps } from '../../core/stepNavigation'
import { EMPTY_CHARACTER_FORM_VALUES } from '../../shared/formNormalization'
import * as sharedStyles from '../../shared/builderShared.css'
import { CharacterGrantedGroups } from './CharacterGrantedGroups'
import * as styles from './characterReview.css'
import type { CharacterBuilderStepProps } from '../../core/CharacterBuilderStep.types'

export const CharacterReviewStep = withForm({
  defaultValues: EMPTY_CHARACTER_FORM_VALUES,
  props: {} as CharacterBuilderStepProps & {
    onOpen: (target: CharacterBuilderTarget) => void
    onOpenGroupsChange: (groupIds: string[]) => void
    openGroups: string[]
  },
  render: function RenderCharacterReview({ onOpen, onOpenGroupsChange, openGroups, payload }) {
    const summary = payload.resolution.summary
    const groups = characterBuilderSteps.flatMap((step) => {
      const items = payload.view.review.items.filter((item) => item.sectionId === step.id)
      return items.length ? [{ step, items }] : []
    })

    return (
      <div className={sharedStyles.section}>
        <header className={styles.reviewReadinessHeader}>
          <div>
            <h3 className={styles.reviewReadinessTitle}>
              {payload.view.review.ready ? 'Ready to activate' : 'Needs attention'}
            </h3>
            <Text className={sharedStyles.mutedText}>
              {payload.view.review.ready
                ? 'Your character is ready to play.'
                : 'Open each item below to finish it, then activate this character.'}
            </Text>
          </div>
          <Text flex='none' fw={750}>{`Level ${summary.totalLevel}`}</Text>
        </header>
        <dl className={styles.reviewSummary}>
          <ReviewFact
            label='Race'
            value={
              summary.selectedRace?.subraceLabel ??
              summary.selectedRace?.raceLabel ??
              'Not selected'
            }
          />
          <ReviewFact
            label='Background'
            value={summary.selectedBackground?.label ?? 'Not selected'}
          />
          <ReviewFact
            label='Classes'
            value={
              summary.classes.length
                ? summary.classes
                    .map((classRecord) => `${classRecord.classLabel} ${classRecord.classLevel}`)
                    .join(', ')
                : 'Not selected'
            }
          />
          <ReviewFact
            label='Abilities'
            value={`${Object.keys(summary.abilities).length} of 6 assigned`}
          />
        </dl>
        {groups.length ? (
          <div className={styles.reviewBlockers}>
            {groups.map(({ step, items }) => (
              <section key={step.id} className={styles.reviewBlockerGroup}>
                <h4 className={styles.reviewBlockerTitle}>{step.label}</h4>
                <CharacterChoiceLinks items={items} onOpen={onOpen} />
              </section>
            ))}
          </div>
        ) : null}
        <CharacterGrantedGroups
          groups={payload.view.review.granted}
          openGroups={openGroups}
          onOpen={onOpen}
          onOpenGroupsChange={onOpenGroupsChange}
        />
      </div>
    )
  }
})

function ReviewFact({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.reviewFact}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
