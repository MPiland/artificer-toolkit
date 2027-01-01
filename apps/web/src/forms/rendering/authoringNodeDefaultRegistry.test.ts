import { FACET_PLACE_NODE_MAPS } from '@artificer-toolkit/shared/maps'
import { describe, expect, it } from 'vitest'
import { getAuthoringDefaultKind, getSoleFacetSubject } from './authoringNodeDefaultRegistry'
import { hasAuthoringDefaultKind } from './authoringNodeDefaultRegistry.testUtils'

describe('getAuthoringDefaultKind', () => {
  it.each([
    ['featureBasics', 'feature'],
    ['creatureFeature', 'feature'],
    ['creatureOption', 'option'],
    ['featureEffect', 'effect'],
    ['spellEffect', 'effect'],
    ['spellInvocation', 'invocation'],
    ['featureOptionActionReference', 'featureOptionActionReference'],
    ['featureRollDefinition', 'featureRollDefinition'],
    ['featureRollExpression', 'diceExpression'],
    ['characterFacetContext', 'facetContext'],
    ['nonManifestResultBlock', 'resultBlock'],
    ['shapeMeasurement', 'measurement'],
    ['vehicleString', 'string']
  ])('normalizes %s to %s', (mapId, expected) => {
    expect(getAuthoringDefaultKind(mapId)).toBe(expected)
  })

  it('registers the restriction maps of every place', () => {
    for (const { mapId } of Object.values(FACET_PLACE_NODE_MAPS))
      expect(getAuthoringDefaultKind(mapId)).toBe('facet')
    expect(getAuthoringDefaultKind('facetContext.MODIFIER_GRANT')).toBe('facetContext')
  })

  it('fills in a context’s subject only where its place reads one', () => {
    expect(getSoleFacetSubject('facetContext.FEATURE_OPTION')).toBe('CHARACTER')
    expect(getSoleFacetSubject('facetContext.SAVE_PATH')).toBe('CREATURE')
    expect(getSoleFacetSubject('facetContext.FEATURE')).toBeUndefined()
    // A feat's prerequisites ask about its Character only.
    expect(getSoleFacetSubject('characterFacetContext')).toBe('CHARACTER')
  })

  it('rejects unregistered maps instead of creating incomplete generic rows', () => {
    expect(hasAuthoringDefaultKind('unknownMap')).toBe(false)
    expect(() => getAuthoringDefaultKind('unknownMap')).toThrow(
      'No authoring default factory is registered'
    )
  })
})
