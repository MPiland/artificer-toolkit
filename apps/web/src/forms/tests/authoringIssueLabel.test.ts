import { describe, expect, it } from 'vitest'
import { chainMail } from '@artificer-toolkit/source-data/srd/equipment/chain-mail.js'
import { createEditLoaderData } from '#domains/authoredRouteStory.fixtures'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { describeIssuePath } from '../rendering/authoringIssueLabel'

const draft = createEditLoaderData('class', 'ownedDraft').authoringData.draft!

async function resolveClass() {
  return resolveFixtureNodeRuntime({
    mapId: 'class',
    systemId: draft.systemId,
    values: draft.payload
  })
}

describe('the field an issue is about', () => {
  it('uses the form labels and numbers list rows', async () => {
    const model = await resolveClass()

    expect(describeIssuePath(model, ['label'])).toBe('Name')
    expect(describeIssuePath(model, ['features', 0, 'label'])).toBe('Feature 1, Name')
  })

  it('names a refused restriction the way its boxes do', async () => {
    const model = await resolveFixtureNodeRuntime({ mapId: 'equipment', values: chainMail })
    const restrictions = ['modifiers', 1, 'restrictions', 'groups', 0, 'contexts', 0]

    expect(describeIssuePath(model, restrictions)).toBe(
      'Modifier 2, Restrictions, Restriction 1, Subject 1'
    )
    expect(describeIssuePath(model, [...restrictions, 'conditions', 0, 'constraint'])).toBe(
      'Modifier 2, Restrictions, Restriction 1, Subject 1, Condition 1, Match'
    )
  })
  it('reads an unowned path as words, without a raw path or an id', () => {
    expect(describeIssuePath(undefined, ['parentClassId'])).toBe('Parent class')
    expect(describeIssuePath(undefined, ['effects', 0, 'abilities', 'CHARISMA'])).toBe(
      'Effect 1, Abilities, Charisma'
    )
    expect(describeIssuePath(undefined, ['charges', '3f0c2a9e-1111-4222-8333-944455556666'])).toBe(
      'Charges'
    )
  })
})
