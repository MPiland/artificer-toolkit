import { useLayoutEffect, useMemo } from 'react'
import { replaceEqualDeep } from '@tanstack/react-query'
import type { AuthoredValidationIssueDto } from '@artificer-toolkit/schema/api/content'
import { RESOLUTION_DEBOUNCE_MS, useDebouncedFormState } from '../hooks/useDebouncedFormState'
import { useAuthoringResolvedModel } from '../hooks/useAuthoringResolvedModel'
import { toResolvedNodeValues } from '../node-map/nodeFormUtils'
import type { AuthoringStepWarningMap, FieldMetaSnapshot } from '../validation/authoringProgress'
import { applyRowIdentityFills, findRowIdentityFills } from '../rendering/rowIdentity'
import { buildAuthoringNavigationTree } from './authoringNavigation'
import type { AuthoringFormNavigationState } from './AuthoringFormContext'
import type { AuthoredForm } from './useAuthoredFormInstance'

const EMPTY_NAVIGATION_STATE: AuthoringFormNavigationState = {
  isComplete: false,
  navigationTargets: [],
  navigationTree: undefined,
  progressSummary: undefined,
  stepStatuses: {},
  visibleSteps: []
}

/**
 * Resolves the authored form's node model and its step navigation from the form's debounced state.
 * Typing re-renders nothing here until the pause; unchanged parts of the navigation keep their
 * identity, so readers re-render only when a status, target or step actually changed.
 */
export function useAuthoredFormDerivedState({
  enabled,
  form,
  makesRowIds,
  mapId,
  stepWarnings,
  systemId,
  validationIssues
}: {
  enabled: boolean
  form: AuthoredForm
  /** True for a record that was never published, so its rows may still be given ids. */
  makesRowIds: boolean
  mapId: string | undefined
  stepWarnings: AuthoringStepWarningMap
  systemId: string | undefined
  validationIssues: readonly AuthoredValidationIssueDto[]
}) {
  const formState = useDebouncedFormState(form, RESOLUTION_DEBOUNCE_MS, enabled)
  const values = useMemo(() => toResolvedNodeValues(formState.values), [formState.values])
  const resolution = useAuthoringResolvedModel({
    mapId: mapId ?? 'pending',
    resolveModel: enabled && Boolean(mapId),
    systemId,
    values
  })
  // A loaded draft gets the values its rows are missing before anything draws them. The debounced
  // values only say when to look again; the form holds what is missing now.
  const rowFills = useMemo(
    () => (values ? findRowIdentityFills(resolution.model, form.state.values, makesRowIds) : []),
    [form, makesRowIds, resolution.model, values]
  )
  useLayoutEffect(() => applyRowIdentityFills(form, rowFills), [form, rowFills])
  const model = rowFills.length > 0 ? undefined : resolution.model
  const shareNavigationState = useMemo(() => {
    let previous = EMPTY_NAVIGATION_STATE
    return (next: AuthoringFormNavigationState) => (previous = replaceEqualDeep(previous, next))
  }, [])
  const navigation = useMemo(() => {
    if (!enabled || !mapId || !model) return EMPTY_NAVIGATION_STATE

    const tree = buildAuthoringNavigationTree({
      fieldMeta: formState.fieldMeta as Partial<Record<string, FieldMetaSnapshot>>,
      mapId,
      model,
      values,
      validationIssues,
      warnings: stepWarnings
    })

    return shareNavigationState({
      ...tree,
      isComplete:
        !resolution.error &&
        Object.values(tree.stepStatuses).every((status) => status === 'complete'),
      visibleSteps: resolution.steps
    })
  }, [
    enabled,
    formState.fieldMeta,
    mapId,
    model,
    resolution.error,
    resolution.steps,
    shareNavigationState,
    stepWarnings,
    validationIssues,
    values
  ])

  return { navigation, resolution: { ...resolution, model } }
}
