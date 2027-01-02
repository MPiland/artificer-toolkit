import type { ReactNode } from 'react'
import { Text } from '@mantine/core'
import { isSameCharacterProvenanceIdentity } from '@artificer-toolkit/shared/subjects/authored'
import type {
  CharacterBuilderChosenGrantChoiceViewDto,
  CharacterBuilderFeatViewDto,
  CharacterBuilderFeatureChoiceViewDto,
  CharacterBuilderGrantSummaryItemDto
} from '@artificer-toolkit/schema/api/characterBuilder'
import { withForm } from '#forms/app-form/AppForm'
import { renderSanitizedRichHtml } from '#lib/richText'
import { HelpIcon } from '#ui/primitives/HelpIcon'
import type { CharacterBuilderStepProps } from '../core/CharacterBuilderStep.types'
import { clearRemovedOptionChoices } from '../shared/dependencyClearing'
import { EMPTY_CHARACTER_FORM_VALUES } from '../shared/formNormalization'
import { CharacterChosenGrantChoices } from './CharacterChosenGrantChoices'
import { CharacterGrantedFeatures, type PresentedFeature } from './CharacterGrantedFeatures'
import { getAllChosenGrantChoices } from './choiceOptions'
import * as styles from './characterChoices.css'

type FeatGiver = CharacterBuilderFeatViewDto['givenBy']

/** Features with every choice they ask for: their own, their chosen options' and their feats'. */
export const CharacterFeatures = withForm({
  defaultValues: EMPTY_CHARACTER_FORM_VALUES,
  props: {} as CharacterBuilderStepProps & {
    children?: ReactNode
    featureChoices: CharacterBuilderFeatureChoiceViewDto[]
    features: PresentedFeature[]
    grantChoices: CharacterBuilderChosenGrantChoiceViewDto[]
    presentation?: 'cards' | 'rows'
    renderFeatureControls?: (feature: CharacterBuilderGrantSummaryItemDto) => ReactNode
  },
  render: function RenderCharacterFeatures({
    children,
    featureChoices,
    features,
    form,
    grantChoices,
    payload,
    presentation,
    readOnly,
    renderFeatureControls
  }): ReactNode {
    return (
      <form.AppField name='intent.chosenGrantSelections'>
        {(grantField) => (
          <form.AppField name='intent.featureAcquisitions'>
            {(featureField) => (
              <CharacterGrantedFeatures
                acquisitions={featureField.state.value}
                choices={featureChoices}
                features={features}
                presentation={presentation}
                readOnly={readOnly}
                showSourceBadge={false}
                showTitle={false}
                renderFeatureControls={(feature) => (
                  <>
                    {renderFeatureControls?.(feature)}
                    <CharacterChosenGrantChoices
                      allChoices={getAllChosenGrantChoices(payload.view)}
                      choices={grantChoices.filter(
                        (choice) => choice.ownerFeatureId === feature.id
                      )}
                      presentation='controls'
                      readOnly={readOnly}
                      renderGivenFeats={(choiceId) => (
                        <CharacterGivenFeats
                          form={form}
                          givenBy={{ source: feature.source, choiceId }}
                          payload={payload}
                          readOnly={readOnly}
                        />
                      )}
                      selections={grantField.state.value}
                      onChange={grantField.handleChange}
                    />
                    <CharacterGivenFeats
                      form={form}
                      givenBy={{ source: feature.source, featureId: feature.id }}
                      payload={payload}
                      readOnly={readOnly}
                    />
                  </>
                )}
                onChange={(acquisitions) => {
                  featureField.handleChange(acquisitions)
                  grantField.handleChange(
                    clearRemovedOptionChoices(grantField.state.value, acquisitions)
                  )
                }}
              >
                {children}
              </CharacterGrantedFeatures>
            )}
          </form.AppField>
        )}
      </form.AppField>
    )
  }
})

/** The choices of the feats one pick, feature or feat gives, shown where the feat is given. */
const CharacterGivenFeats = withForm({
  defaultValues: EMPTY_CHARACTER_FORM_VALUES,
  props: {} as CharacterBuilderStepProps & { givenBy: FeatGiver },
  render: function RenderCharacterGivenFeats({ form, givenBy, payload, readOnly }): ReactNode {
    const { feats } = payload.view
    return feats
      .filter((feat) => isGivenBy(feat, givenBy) && asksForChoices(feat, feats))
      .map((feat) => {
        const source = { kind: 'FEAT' as const, featId: feat.featId }
        return (
          <section key={feat.featId} aria-label={feat.label} className={styles.givenFeat}>
            <div className={styles.givenFeatHeader}>
              <Text fw={700}>{feat.label}</Text>
              {feat.description?.trim() ? (
                <HelpIcon label={feat.label}>{renderSanitizedRichHtml(feat.description)}</HelpIcon>
              ) : null}
            </div>
            <form.AppField name='intent.chosenGrantSelections'>
              {(grantField) => (
                <CharacterChosenGrantChoices
                  allChoices={getAllChosenGrantChoices(payload.view)}
                  choices={feat.grantChoices.filter((choice) => !choice.ownerFeatureId)}
                  presentation='row'
                  readOnly={readOnly}
                  renderGivenFeats={(choiceId) => (
                    <CharacterGivenFeats
                      form={form}
                      givenBy={{ source, choiceId }}
                      payload={payload}
                      readOnly={readOnly}
                    />
                  )}
                  selections={grantField.state.value}
                  onChange={grantField.handleChange}
                />
              )}
            </form.AppField>
            <CharacterFeatures
              featureChoices={feat.featureChoices}
              features={feat.features.filter(
                (feature) =>
                  feat.featureChoices.some((choice) => choice.featureId === feature.id) ||
                  feat.grantChoices.some((choice) => choice.ownerFeatureId === feature.id) ||
                  feats.some(
                    (other) =>
                      isGivenBy(other, { source, featureId: feature.id }) &&
                      asksForChoices(other, feats)
                  )
              )}
              form={form}
              grantChoices={feat.grantChoices}
              payload={payload}
              presentation='rows'
              readOnly={readOnly}
            />
            <CharacterGivenFeats
              form={form}
              givenBy={{ source }}
              payload={payload}
              readOnly={readOnly}
            />
          </section>
        )
      })
  }
})

/** A pick names its choice; an automatic grant names its feature, or only the feat itself. */
function isGivenBy({ givenBy }: CharacterBuilderFeatViewDto, giver: FeatGiver): boolean {
  if (givenBy.choiceId || giver.choiceId) return givenBy.choiceId === giver.choiceId
  return (
    givenBy.featureId === giver.featureId &&
    isSameCharacterProvenanceIdentity(givenBy.source, giver.source)
  )
}

function asksForChoices(
  feat: CharacterBuilderFeatViewDto,
  feats: CharacterBuilderFeatViewDto[]
): boolean {
  return (
    feat.grantChoices.length > 0 ||
    feat.featureChoices.length > 0 ||
    feats.some(
      (other) =>
        other.givenBy.source.kind === 'FEAT' &&
        other.givenBy.source.featId === feat.featId &&
        asksForChoices(other, feats)
    )
  )
}
