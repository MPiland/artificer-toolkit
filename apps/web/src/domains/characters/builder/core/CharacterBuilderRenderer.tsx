import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Text } from '@mantine/core'
import { useSelector } from '@tanstack/react-form'
import { useRouterState } from '@tanstack/react-router'
import { withForm } from '#forms/app-form/AppForm'
import { useAuthoringNavigation, useAuthoringSession } from '#forms/layout/AuthoringFormContext'
import { readAuthoringStep } from '#forms/layout/authoringSearch'
import { EMPTY_CHARACTER_FORM_VALUES, toCharacterFormValues } from '../shared/formNormalization'
import {
  getCharacterBuilderDeferredResolutionFingerprint,
  getCharacterBuilderImmediateResolutionFingerprint
} from '../state/resolutionFingerprints'
import type { CharacterBuilderRendererProps } from './CharacterBuilderRenderer.types'
import { getCharacterBuilderStep } from '../state/characterBuilderAuthoringState'
import { characterBuilderSteps } from './stepNavigation'
import {
  CHARACTER_BUILDER_TIMING_MARK,
  CHARACTER_BUILDER_TIMING_MEASURE,
  completeCharacterBuilderTiming,
  markCharacterBuilderTiming,
  startCharacterBuilderTiming
} from './characterBuilder.performance'
import * as styles from '../shared/builderShared.css'
import { CharacterChoiceLinks } from '../choices/CharacterChoiceLinks'
import type { CharacterBuilderTarget } from '../choices/CharacterStepLink'
import { focusBuilderChoice } from '../choices/choiceAnchor'
import { CharacterBasicsStep } from '../steps/basics/CharacterBasicsStep'
import { CharacterRaceStep } from '../steps/race/CharacterRaceStep'
import { CharacterClassesStep } from '../steps/classes/CharacterClassesStep'
import { CharacterBackgroundStep } from '../steps/background/CharacterBackgroundStep'
import { CharacterDetailsStep } from '../steps/details/CharacterDetailsStep'
import { CharacterNotesStep } from '../steps/notes/CharacterNotesStep'
import { CharacterAbilitiesStep } from '../steps/abilities/CharacterAbilitiesStep'
import { CharacterEquipmentStep } from '../steps/equipment/CharacterEquipmentStep'
import { CharacterReviewStep } from '../steps/review/CharacterReviewStep'

export const CharacterBuilderRenderer = withForm({
  defaultValues: EMPTY_CHARACTER_FORM_VALUES,
  props: {} as CharacterBuilderRendererProps,
  render: function RenderCharacterBuilder({
    form,
    onResolve,
    onStepChange,
    payload,
    resolveDebounceMs = 150
  }) {
    const { activeStepId, goToStep } = useAuthoringNavigation()
    const { readOnly } = useAuthoringSession()
    const values = useSelector(form.store, (state) => state.values)
    const immediateResolutionFingerprint = useSelector(form.store, (state) =>
      getCharacterBuilderImmediateResolutionFingerprint(state.values)
    )
    const deferredResolutionFingerprint = useSelector(form.store, (state) =>
      getCharacterBuilderDeferredResolutionFingerprint(state.values)
    )
    const activeStep = getCharacterBuilderStep(
      activeStepId ?? payload.resolution.recommendedSectionId
    )
    const payloadFormValues = useMemo(() => toCharacterFormValues(payload), [payload])
    const resolutionPending =
      immediateResolutionFingerprint !==
        getCharacterBuilderImmediateResolutionFingerprint(payloadFormValues) ||
      deferredResolutionFingerprint !==
        getCharacterBuilderDeferredResolutionFingerprint(payloadFormValues)
    const [isResolving, setIsResolving] = useState(false)
    const latestValuesRef = useRef(values)
    useEffect(() => {
      latestValuesRef.current = values
    }, [values])
    const previousImmediateFingerprintRef = useRef(immediateResolutionFingerprint)
    const resolveRequestIdRef = useRef(0)
    const hasMarkedBuilderShellReadyRef = useRef(false)
    const hasCommittedInitialPanelRef = useRef(false)

    const markBuilderShellReady = useCallback((node: HTMLDivElement | null) => {
      if (!node || hasMarkedBuilderShellReadyRef.current) return

      markCharacterBuilderTiming(CHARACTER_BUILDER_TIMING_MARK.BUILDER_SHELL_READY)
      hasMarkedBuilderShellReadyRef.current = true
    }, [])

    useEffect(() => {
      if (readOnly || !resolutionPending) {
        setIsResolving(false)
        return
      }

      const resolvesImmediately =
        previousImmediateFingerprintRef.current !== immediateResolutionFingerprint
      previousImmediateFingerprintRef.current = immediateResolutionFingerprint
      const requestId = resolveRequestIdRef.current + 1
      resolveRequestIdRef.current = requestId
      setIsResolving(true)
      startCharacterBuilderTiming(CHARACTER_BUILDER_TIMING_MARK.RESOLUTION_INTENT)
      const timeoutId = window.setTimeout(
        () => {
          void Promise.resolve(onResolve(latestValuesRef.current)).finally(() => {
            if (resolveRequestIdRef.current === requestId) setIsResolving(false)
          })
        },
        resolvesImmediately ? 0 : resolveDebounceMs
      )

      return () => window.clearTimeout(timeoutId)
    }, [
      readOnly,
      deferredResolutionFingerprint,
      immediateResolutionFingerprint,
      onResolve,
      resolveDebounceMs,
      resolutionPending
    ])

    useEffect(() => {
      completeCharacterBuilderTiming({
        endMark: CHARACTER_BUILDER_TIMING_MARK.RESOLUTION_RECONCILED,
        measure: CHARACTER_BUILDER_TIMING_MEASURE.RESOLUTION,
        startMark: CHARACTER_BUILDER_TIMING_MARK.RESOLUTION_INTENT
      })
    }, [payload])

    useEffect(() => {
      if (!hasCommittedInitialPanelRef.current) {
        markCharacterBuilderTiming(CHARACTER_BUILDER_TIMING_MARK.FIRST_ACTIVE_PANEL_COMMITTED)
        hasCommittedInitialPanelRef.current = true
        return
      }

      completeCharacterBuilderTiming({
        endMark: CHARACTER_BUILDER_TIMING_MARK.STEP_PANEL_COMMITTED,
        measure: CHARACTER_BUILDER_TIMING_MEASURE.STEP_NAVIGATION,
        startMark: CHARACTER_BUILDER_TIMING_MARK.STEP_NAVIGATION_INTENT
      })
    }, [activeStep.id])

    useEffect(() => {
      void onStepChange()
    }, [activeStepId, onStepChange])

    // Open on the recommended step once, unless the URL named a step or the user left the first.
    const urlStepId = useRouterState({
      select: (state) => readAuthoringStep(state.location.search)
    })
    const openedRecommendedStepRef = useRef(false)
    const recommendedStepId = payload.resolution.recommendedSectionId
    useEffect(() => {
      if (!recommendedStepId || openedRecommendedStepRef.current) return
      openedRecommendedStepRef.current = true
      if (
        urlStepId === undefined &&
        activeStepId === characterBuilderSteps[0].id &&
        activeStepId !== recommendedStepId
      )
        goToStep(recommendedStepId)
    }, [activeStepId, goToStep, recommendedStepId, urlStepId])

    // A choice or feature the player asked to open is focused once its step is on screen.
    const [requested, setRequested] = useState<CharacterBuilderTarget>()
    const contentRef = useRef<HTMLDivElement>(null)
    const [openReviewGroups, setOpenReviewGroups] = useState<string[]>([])
    const openTarget = (target: CharacterBuilderTarget) => {
      setRequested(target)
      goToStep(target.sectionId)
    }
    useEffect(() => {
      if (requested?.sectionId !== activeStep.id) return
      if (contentRef.current) focusBuilderChoice(contentRef.current, requested.id)
      setRequested(undefined)
    }, [activeStep.id, requested])

    return (
      <div ref={markBuilderShellReady} className={styles.builderRoot}>
        <div className={styles.builderHeader}>
          <div>
            <h2 id='character-builder-active-step-title' className={styles.title}>
              {activeStep.label}
            </h2>
            <Text className={styles.stepDescription}>{activeStep.description}</Text>
          </div>
        </div>
        {/* Review lists these itself, beside the choices still missing. */}
        {payload.resolution.validations.length && activeStep.id !== 'REVIEW' ? (
          <Alert color='yellow'>
            <CharacterChoiceLinks items={payload.resolution.validations} onOpen={openTarget} />
          </Alert>
        ) : null}
        <div
          ref={contentRef}
          className={styles.resolverContent}
          aria-busy={isResolving}
          aria-labelledby='character-builder-active-step-title'
        >
          {activeStep.id === 'BASICS' ? (
            <CharacterBasicsStep form={form} payload={payload} readOnly={readOnly} />
          ) : null}
          {activeStep.id === 'RACE' ? (
            <CharacterRaceStep form={form} payload={payload} readOnly={readOnly} />
          ) : null}
          {activeStep.id === 'CLASSES' ? (
            <CharacterClassesStep
              form={form}
              payload={payload}
              readOnly={readOnly}
              requestedChoiceId={requested?.id}
            />
          ) : null}
          {activeStep.id === 'BACKGROUND' ? (
            <CharacterBackgroundStep form={form} payload={payload} readOnly={readOnly} />
          ) : null}
          {activeStep.id === 'DETAILS' ? (
            <CharacterDetailsStep form={form} payload={payload} readOnly={readOnly} />
          ) : null}
          {activeStep.id === 'NOTES' ? (
            <CharacterNotesStep form={form} payload={payload} readOnly={readOnly} />
          ) : null}
          {activeStep.id === 'ABILITIES' ? (
            <CharacterAbilitiesStep form={form} payload={payload} readOnly={readOnly} />
          ) : null}
          {activeStep.id === 'EQUIPMENT' ? (
            <CharacterEquipmentStep form={form} payload={payload} readOnly={readOnly} />
          ) : null}
          {activeStep.id === 'REVIEW' ? (
            <CharacterReviewStep
              form={form}
              payload={payload}
              readOnly={readOnly}
              openGroups={openReviewGroups}
              onOpen={openTarget}
              onOpenGroupsChange={setOpenReviewGroups}
            />
          ) : null}
        </div>
      </div>
    )
  }
})
