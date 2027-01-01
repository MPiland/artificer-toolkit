import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { NodeRuntimeResolveResponseDto } from '@artificer-toolkit/schema/api/nodeRuntime'
import { authoredRouteStorySystem } from '#domains/authoredRouteStory.fixtures'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { playedFeatureLabels, playedVehicleFeature } from '#test/playedVehicleFeature'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { useAppForm } from '../app-form/AppForm'
import { GuidedFeatureAccordion } from '../guided/GuidedFeatureAccordion'
import { AuthoringLayout } from '../layout/AuthoringLayout'
import { FormRenderer } from '../rendering/FormRenderer'

// The switch D250 left off, turned on before any form reads it: nothing else changes.
await vi.hoisted(async () => {
  const { FEATURE_HOLDERS } = await import('@artificer-toolkit/shared/core')
  Object.assign(FEATURE_HOLDERS.VEHICLE, { offersActions: true })
})

type FormValues = Record<string, unknown>

const FeatureRenderer = FormRenderer<FormValues>({ defaultValues: {} })

describe('a Vehicle feature once what it does in play is switched on (D250)', () => {
  it('offers its effects, charges, option choices and options in the Advanced form', async () => {
    const model = await resolveFixtureNodeRuntime({
      mapId: 'vehicleFeature',
      values: playedVehicleFeature
    })
    render(
      <TestRouterProvider>
        <FeatureHarness model={model} />
      </TestRouterProvider>
    )

    expect(await screen.findByRole('textbox', { name: 'Name' })).toBeInTheDocument()
    for (const label of playedFeatureLabels)
      expect(screen.queryAllByText(label), label).not.toHaveLength(0)
  }, 30_000)

  it('asks whether it is used in play in the Guided form', () => {
    renderWithAppProviders(
      <GuidedFeatureAccordion
        features={[{ ...playedVehicleFeature, effects: [], options: [], optionChoices: [] }]}
        holder='vehicle'
        system={authoredRouteStorySystem}
        onAdvanced={undefined}
        onChange={() => undefined}
      />
    )

    expect(screen.getByRole('button', { name: /It is used in play/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /It gives/ })).not.toBeInTheDocument()
  })
})

function FeatureHarness({ model }: { model: NodeRuntimeResolveResponseDto }) {
  const form = useAppForm({
    defaultValues: playedVehicleFeature as FormValues,
    onSubmit: async () => undefined
  })

  return (
    <AuthoringLayout>
      <form.AppForm>
        <FeatureRenderer
          form={form}
          mapId={model.mapId}
          model={model}
          renderAllSteps
          resolveModel={false}
          updateAuthoringState={false}
        />
      </form.AppForm>
    </AuthoringLayout>
  )
}
