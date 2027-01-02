import { useCallback, useMemo, useState, type ReactNode } from 'react'
import type { NodeRuntimeResolveResponseDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import {
  useAuthoringNavigation,
  useAuthoringResolution,
  useAuthoringSession
} from '../layout/AuthoringFormContext'
import { BASICS_SECTION_ID, toResolvedNodeValues } from '../node-map/nodeFormUtils'
import { useAuthoringResolvedModel } from '../hooks/useAuthoringResolvedModel'
import { RESOLUTION_DEBOUNCE_MS, useDebouncedFormState } from '../hooks/useDebouncedFormState'
import { withForm } from '../app-form/AppForm'
import { getAuthoringFieldValue, toTypedAuthoringFieldName } from '../utils/pathUtils'
import { toEditorValues, isRenderableNode } from './FormRenderer.utils'
import { useStructuralChangeGuard, type StructuralChangeGuard } from './useStructuralChangeGuard'
import {
  AuthoringRendererInteractionsProvider,
  AuthoringRendererScopeProvider,
  type AuthoringRendererInteractions,
  type AuthoringRendererScope,
  type GroupEditorTransaction,
  type GroupRemoval,
  type RenderChildAuthoringSchema
} from './FormRenderer.context'
import { createResolvedInputField } from './ResolvedInputField.factory'
import { createResolvedArrayGroup } from './ResolvedArrayGroup.factory'
import { createResolvedObjectGroup } from './ResolvedObjectGroup.factory'
import { AuthoringValidationAlert } from './AuthoringValidationAlert'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import { StructuralChangeConfirmationModal } from './StructuralChangeConfirmationModal'
import * as styles from './FormRenderer.css'
import { Loader, Stack, Text } from '@mantine/core'
import { CircleHelp } from 'lucide-react'
import { AuthoringArtworkControl } from '../AuthoringArtworkControl'
import { AuthoringResolutionAlert } from './AuthoringResolutionAlert'

type FormRendererOptions<TValues extends object> = {
  defaultValues: TValues
}

type SharedRendererProps = {
  ancestors?: readonly Record<string, unknown>[]
  canvasContent?: ReactNode
  currentStepId?: string
  fieldPathPrefix?: string
  mapId?: string
  model?: NodeRuntimeResolveResponseDto
  parentValues?: Record<string, unknown>
  readOnly?: boolean
  renderAllSteps?: boolean
  /** False where the caller draws the removal of the groups it hands over. */
  removesGroups?: boolean
  resolveModel?: boolean
  systemId?: string
  structuralChangeGuard?: StructuralChangeGuard
  updateAuthoringState?: boolean
}

function isSameAuthoringLabel(left: string, right: string) {
  return left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase()
}

export function FormRenderer<TValues extends object>({
  defaultValues
}: FormRendererOptions<TValues>) {
  const ResolvedInputField = createResolvedInputField(defaultValues)
  const ResolvedArrayGroup = createResolvedArrayGroup(defaultValues)
  const ResolvedObjectGroup = createResolvedObjectGroup(defaultValues)
  const Renderer = withForm({
    defaultValues,
    props: {} as SharedRendererProps,
    render: function Render({
      ancestors,
      canvasContent,
      currentStepId,
      fieldPathPrefix,
      form,
      mapId,
      model,
      parentValues,
      readOnly,
      renderAllSteps = false,
      removesGroups = true,
      resolveModel,
      systemId,
      structuralChangeGuard: inheritedStructuralChangeGuard,
      updateAuthoringState = true
    }) {
      const session = useAuthoringSession()
      const navigation = useAuthoringNavigation()
      const providerResolution = useAuthoringResolution()
      const [expandedInlineRowIds, setExpandedInlineRowIds] = useState<ReadonlySet<string>>(
        () => new Set()
      )
      const [groupEditor, setGroupEditor] = useState<GroupEditorTransaction>()
      const [groupRemoval, setGroupRemoval] = useState<GroupRemoval>()
      const resolvedFieldPathPrefix = fieldPathPrefix
      const resolvedMapId = mapId ?? session.mapId
      const resolvedReadOnly = readOnly ?? session.readOnly
      const resolvedResolveModel = resolveModel ?? session.resolveModel
      const resolvedSystemId = systemId ?? session.systemId
      const formValues = useDebouncedFormState(form, RESOLUTION_DEBOUNCE_MS).values
      const rootValues = useMemo(() => toResolvedNodeValues(formValues), [formValues])
      const localStructuralChangeGuard = useStructuralChangeGuard({
        form,
        rootMapId: resolvedMapId,
        rootSystemId: resolvedSystemId
      })
      const structuralChangeGuard = inheritedStructuralChangeGuard ?? localStructuralChangeGuard
      const ownsStructuralChangeGuard = inheritedStructuralChangeGuard === undefined
      const values = useMemo(() => {
        if (!resolvedFieldPathPrefix) return rootValues

        return toEditorValues(getAuthoringFieldValue(rootValues, resolvedFieldPathPrefix))
      }, [resolvedFieldPathPrefix, rootValues])
      const childAncestors = useMemo(
        () => (parentValues ? [parentValues, ...(ancestors ?? [])] : ancestors),
        [ancestors, parentValues]
      )
      // The layout's root renderer shares the provider's resolution; nested and standalone
      // renderers resolve their own scope.
      const ownResolution = useAuthoringResolvedModel({
        ancestors,
        mapId: resolvedMapId ?? 'pending',
        model,
        resolveModel: !updateAuthoringState && Boolean(resolvedMapId) && resolvedResolveModel,
        parentValues,
        systemId: resolvedSystemId,
        values
      })
      const {
        model: activeModel,
        error: resolutionError,
        isRetrying,
        refetch: retryResolution
      } = updateAuthoringState ? providerResolution : ownResolution
      const validationTargets = navigation.navigationTargets
      const visibleSteps = updateAuthoringState ? navigation.visibleSteps : ownResolution.steps
      const currentStep = currentStepId
        ? visibleSteps.find((step) => step.id === currentStepId)
        : updateAuthoringState
          ? navigation.activeStep
          : visibleSteps[0]
      const renderChild = useCallback<RenderChildAuthoringSchema>(
        (options) => {
          const childModel =
            options.model ??
            getResolvedAuthoringScope(activeModel, options.mapId, options.fieldPathPrefix)

          return (
            <Renderer
              {...options}
              form={form}
              model={childModel}
              resolveModel={resolvedResolveModel && childModel === undefined}
              systemId={resolvedSystemId}
              structuralChangeGuard={structuralChangeGuard}
              updateAuthoringState={false}
            />
          )
        },
        [activeModel, form, resolvedResolveModel, resolvedSystemId, structuralChangeGuard]
      )
      const rendererScope = useMemo<AuthoringRendererScope>(
        () => ({
          childAncestors,
          fieldPathPrefix: resolvedFieldPathPrefix,
          model: activeModel,
          readOnly: Boolean(resolvedReadOnly),
          renderAllSteps,
          renderChild,
          structuralChangeGuard,
          values
        }),
        [
          activeModel,
          childAncestors,
          renderAllSteps,
          renderChild,
          resolvedFieldPathPrefix,
          resolvedReadOnly,
          structuralChangeGuard,
          values
        ]
      )
      const rendererInteractions = useMemo<AuthoringRendererInteractions>(
        () => ({
          expandedInlineRowIds,
          groupEditor,
          groupRemoval,
          setExpandedInlineRowIds,
          setGroupEditor,
          setGroupRemoval
        }),
        [expandedInlineRowIds, groupEditor, groupRemoval]
      )

      const structuralChangeConfirmationModal = ownsStructuralChangeGuard ? (
        <StructuralChangeConfirmationModal guard={structuralChangeGuard} />
      ) : null

      const resolutionAlert = resolutionError ? (
        <AuthoringResolutionAlert isRetrying={isRetrying} onRetry={() => void retryResolution()} />
      ) : null

      if (canvasContent) {
        return (
          <>
            {resolutionAlert}
            <AuthoringValidationAlert
              listsAllIssues={updateAuthoringState}
              validationTargets={validationTargets}
            />
            {canvasContent}
            {structuralChangeConfirmationModal}
          </>
        )
      }

      if (!resolvedMapId) return null

      if (resolutionAlert) return resolutionAlert

      if (!activeModel && resolvedResolveModel) {
        return (
          <Stack
            align='center'
            className={styles.loadingState}
            gap='xs'
            justify='center'
            role='status'
          >
            <Loader size='sm' />
            <Text c='dimmed' size='sm'>
              Loading authoring tools…
            </Text>
          </Stack>
        )
      }

      if (!activeModel) return null

      if (!currentStep) return structuralChangeConfirmationModal
      const renderedSteps = renderAllSteps ? visibleSteps : [currentStep]
      const renderedSections = renderedSteps
        .flatMap((step) => step.sections)
        .filter((section) => section.nodes.some(isRenderableNode))
      const renderedValidationTarget =
        navigation.activeNavigationTarget?.kind === 'step' &&
        navigation.activeNavigationTarget.mapId === resolvedMapId &&
        navigation.activeNavigationTarget.fieldPathPrefix === resolvedFieldPathPrefix
          ? navigation.activeNavigationTarget
          : undefined
      return (
        <AuthoringRendererScopeProvider value={rendererScope}>
          <AuthoringRendererInteractionsProvider value={rendererInteractions}>
            <AuthoringValidationAlert
              listsUnownedIssues={updateAuthoringState}
              target={renderedValidationTarget}
              validationTargets={validationTargets}
            />
            <div className={styles.canvasSectionStack} data-section-surface='panel'>
              {renderedSections.map((section) => {
                const isAdvancedBasics =
                  resolvedMapId === session.mapId &&
                  resolvedFieldPathPrefix === undefined &&
                  session.authoredSession !== undefined &&
                  section.id === BASICS_SECTION_ID &&
                  section === renderedSections[0]
                const sectionNodes =
                  isAdvancedBasics && session.authoredSession?.domain === 'spell'
                    ? [...section.nodes].sort(
                        (left, right) =>
                          ['label', 'level', 'description'].indexOf(String(left.path[0] ?? '')) -
                          ['label', 'level', 'description'].indexOf(String(right.path[0] ?? ''))
                      )
                    : section.nodes

                return (
                  <section key={section.id} aria-labelledby={`authoring-section-${section.id}`}>
                    <div className={styles.sectionHeading}>
                      <h3
                        className={styles.sectionHeadingTitle}
                        id={`authoring-section-${section.id}`}
                      >
                        {section.label}
                      </h3>
                      <CircleHelp size={15} aria-label={`About ${section.label}`} />
                    </div>
                    <div className={isAdvancedBasics ? styles.basicsFieldGrid : styles.fieldGrid}>
                      {sectionNodes.map((node) => {
                        if (!isRenderableNode(node)) return null
                        if (node.kind === 'GROUP') {
                          const hideHeading = isSameAuthoringLabel(section.label, node.label)
                          return node.groupKind === 'ARRAY' ? (
                            <ResolvedArrayGroup
                              key={node.id}
                              form={form}
                              hideHeading={hideHeading}
                              node={node}
                              validationTargets={validationTargets}
                            />
                          ) : (
                            <ResolvedObjectGroup
                              key={node.id}
                              form={form}
                              hideHeading={hideHeading}
                              node={node}
                              removable={removesGroups}
                            />
                          )
                        }

                        return (
                          <ResolvedInputField
                            key={node.id}
                            fieldName={toTypedAuthoringFieldName<TValues>(
                              resolvedFieldPathPrefix,
                              node.path
                            )}
                            form={form}
                            node={node}
                            readOnly={Boolean(resolvedReadOnly)}
                          />
                        )
                      })}
                      {isAdvancedBasics ? (
                        <div className={styles.basicsArtwork}>
                          <AuthoringArtworkControl />
                        </div>
                      ) : null}
                    </div>
                  </section>
                )
              })}
            </div>
            {structuralChangeConfirmationModal}
          </AuthoringRendererInteractionsProvider>
        </AuthoringRendererScopeProvider>
      )
    }
  })

  return Renderer
}
