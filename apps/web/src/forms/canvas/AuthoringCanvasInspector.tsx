import { Button, Group, Text } from '@mantine/core'
import { Trash2 } from 'lucide-react'
import { withForm } from '../app-form/AppForm'
import { FormRenderer } from '../rendering/FormRenderer'
import { isRenderableNode } from '../rendering/FormRenderer.utils'
import type { StructuralChangeGuard } from '../rendering/useStructuralChangeGuard'
import { isCanvasGroup, type CanvasNode } from './authoringCanvasGraph'
import * as styles from './AuthoringCanvas.css'

type FormValues = Record<string, unknown>

type AuthoringCanvasInspectorProps = {
  guard: StructuralChangeGuard
  node: CanvasNode
  onRemove: () => void
  systemId: string
}

const Fields = FormRenderer<FormValues>({ defaultValues: {} })

/** The Advanced form's own controls for one canvas node; its child parts stay on the canvas. */
export const AuthoringCanvasInspector = withForm({
  defaultValues: {} as FormValues,
  props: {} as AuthoringCanvasInspectorProps,
  render: function AuthoringCanvasInspector({ form, guard, node, onRemove, systemId }) {
    const { scope } = node
    const fieldSteps = scope?.steps.map((step) => ({
      ...step,
      sections: step.sections.map((section) => ({
        ...section,
        nodes: section.nodes.filter((field) => !isCanvasGroup(field))
      }))
    }))
    const hasFields = fieldSteps?.some((step) =>
      step.sections.some((section) => section.nodes.some(isRenderableNode))
    )

    return (
      <>
        <Group justify='space-between' align='start' wrap='nowrap'>
          <div>
            <h2 className={styles.heading}>{node.title}</h2>
            {node.kindLabel === node.title ? null : (
              <Text size='sm' c='dimmed'>
                {node.kindLabel}
              </Text>
            )}
          </div>
          {node.removal ? (
            <Button
              type='button'
              size='compact-sm'
              variant='default'
              leftSection={<Trash2 size={14} aria-hidden='true' />}
              disabled={guard.blocked}
              onClick={onRemove}
            >
              Remove
            </Button>
          ) : null}
        </Group>
        {!scope || !fieldSteps ? (
          <Text size='sm' c='dimmed' role='status'>
            Loading fields…
          </Text>
        ) : hasFields ? (
          <Fields
            form={form}
            mapId={scope.mapId}
            model={{ ...scope, steps: fieldSteps }}
            fieldPathPrefix={node.id || undefined}
            renderAllSteps
            resolveModel={false}
            systemId={systemId}
            structuralChangeGuard={guard}
            updateAuthoringState={false}
          />
        ) : (
          <Text size='sm' c='dimmed'>
            This part has no fields of its own. Add parts to it from the palette.
          </Text>
        )}
      </>
    )
  }
})
