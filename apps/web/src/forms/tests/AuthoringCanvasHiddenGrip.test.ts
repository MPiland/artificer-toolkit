import { describe, expect, it } from 'vitest'
import { druid } from '@artificer-toolkit/source-data/srd/creatures/druid.js'
import { normalizeFixtureNodeRuntimeValues } from '#test/nodeRuntimeResolver'
import { getAuthoringFieldValue, setAuthoringFieldValue } from '../utils/pathUtils'

describe("a feature attack's grip", () => {
  const feature = druid.features.findIndex((entry) =>
    entry.effects?.some((effect) => 'grip' in effect)
  )
  const effect = `features[${feature}].effects[0]`
  const stored = druid as unknown as Record<string, unknown>

  it('is kept while its effect is a weapon attack', async () => {
    const normalized = await normalizeFixtureNodeRuntimeValues({
      mapId: 'creature',
      values: stored
    })

    expect(normalized.clearedPaths).toEqual([])
    expect(
      getAuthoringFieldValue(normalized.values as Record<string, unknown>, `${effect}.grip`)
    ).toBe('ONE_HANDED')
  })

  it('is cleared when the trigger stops being a weapon attack, which publication refuses a grip on', async () => {
    const changed = setAuthoringFieldValue(
      stored,
      `${effect}.invocation.triggerCode`,
      'SAVING_THROW'
    )
    const normalized = await normalizeFixtureNodeRuntimeValues({
      mapId: 'creature',
      values: changed
    })

    expect(normalized.clearedPaths.map((path) => path.join('.'))).toContain(
      `features.${feature}.effects.0.grip`
    )
    expect(
      getAuthoringFieldValue(normalized.values as Record<string, unknown>, `${effect}.grip`)
    ).toBeUndefined()
  })
})
