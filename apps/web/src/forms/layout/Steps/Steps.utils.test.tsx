import { describe, expect, it, vi } from 'vitest'
import { toAuthoringRailItems, toAuthoringRailSummaries } from './Steps.utils'

describe('toAuthoringRailItems', () => {
  it('keeps unvisited requirement-free create steps neutral until visited', () => {
    const steps = [{ id: 'details', label: 'Details' }]
    const baseInput = {
      activeSections: [],
      activeStepId: 'details',
      mode: 'create',
      onStepSelect: vi.fn(),
      steps,
      stepStatuses: { details: 'complete' as const }
    }

    expect(toAuthoringRailItems({ ...baseInput, visitedStepIds: new Set() })[0]?.status).toBe(
      'empty'
    )
    expect(
      toAuthoringRailItems({ ...baseInput, visitedStepIds: new Set(['details']) })[0]?.status
    ).toBe('complete')
  })

  it('keeps unvisited incomplete create steps neutral until visited', () => {
    const baseInput = {
      activeSections: [],
      activeStepId: 'details',
      mode: 'create',
      onStepSelect: vi.fn(),
      steps: [{ id: 'details', label: 'Details' }],
      stepStatuses: { details: 'incomplete' as const }
    }

    expect(toAuthoringRailItems({ ...baseInput, visitedStepIds: new Set() })[0]?.status).toBe(
      'empty'
    )
    expect(
      toAuthoringRailItems({ ...baseInput, visitedStepIds: new Set(['details']) })[0]?.status
    ).toBe('incomplete')
  })

  it('shows later warnings even after a visited step was complete', () => {
    const [item] = toAuthoringRailItems({
      activeSections: [],
      activeStepId: 'details',
      currentHref: '/characters/new?source=owned',
      mode: 'create',
      onStepSelect: vi.fn(),
      steps: [{ id: 'details', label: 'Details' }],
      stepStatuses: { details: 'warning' },
      visitedStepIds: new Set(['details'])
    })

    expect(item?.status).toBe('warning')
    expect(item?.navigationHref).toBe('/characters/new?source=owned&step=details')
  })
})

describe('toAuthoringRailSummaries', () => {
  it('does not count incomplete steps as issues', () => {
    const summaries = toAuthoringRailSummaries({
      hasChanges: false,
      mode: 'create',
      summary: {
        completeCount: 1,
        errorCount: 0,
        incompleteCount: 1,
        stepCount: 2,
        warningCount: 0
      }
    })

    expect(summaries[1]).toEqual(
      expect.objectContaining({
        markerLabel: 'No issues',
        status: 'complete',
        value: '0'
      })
    )
  })
})
