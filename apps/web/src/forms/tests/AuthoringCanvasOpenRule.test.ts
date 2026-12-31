import { describe, expect, it } from 'vitest'
import { adultBlackDragon } from '@artificer-toolkit/source-data/srd/creatures/adult-black-dragon.js'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { buildAuthoringCanvasGraph } from '../canvas/authoringCanvasGraph'
import { getOpenKey } from '../canvas/authoringCanvasModel'
import { listCanvasOutline } from '../canvas/listCanvasOutline'

describe('which definitions the canvas starts open', () => {
  const featureAt = (name: string) =>
    `features[${adultBlackDragon.features.findIndex((feature) => feature.label === name)}]`
  const graphOf = async (expanded: ReadonlySet<string>) => {
    const values = structuredClone(adultBlackDragon) as unknown as Record<string, unknown>
    const model = await resolveFixtureNodeRuntime({ mapId: 'creature', values })
    return buildAuthoringCanvasGraph({ model, values, rootKindLabel: 'Creature', expanded })
  }
  const ids = async (opened: readonly string[] = []) =>
    (await graphOf(new Set(opened.map(getOpenKey)))).map((node) => node.id)
  /** The phone's list under Features: each line's name, and whether it is a box that is shown. */
  const underFeatures = async (opened: readonly string[]) => {
    const expanded = new Set(opened.map(getOpenKey))
    const outline = listCanvasOutline(await graphOf(expanded), expanded)
    const from = outline.findIndex(({ node }) => node?.id === 'features')
    const to = outline.findIndex(({ node }) => node?.id === 'proficiencies')
    return outline.slice(from + 1, to).map(({ lead, node }) => ({
      name: node?.title ?? lead?.row.label,
      box: node?.id
    }))
  }

  it('starts every definition of a list of several closed', async () => {
    // The dragon's one damage defense is the only entry of its list, so it is shown under it.
    expect(await ids()).toEqual([
      'root',
      'speeds',
      'senses',
      'damageDefenses',
      'damageDefenses[0]',
      'features',
      'proficiencies'
    ])
  })

  it('opens the only definition a row leads to, and stops at a row that leads to several', async () => {
    const bite = featureAt('Bite')

    // Bite has one effect, whose hit deals two kinds of damage.
    expect((await ids([bite])).filter((id) => id.startsWith(bite))).toEqual([
      bite,
      `${bite}.effects[0]`
    ])
  })

  it('follows a path for as long as each row on it leads to one definition', async () => {
    const claw = featureAt('Claw')
    const damage = `${claw}.effects[0].paths[0].results[0].outcomes[0]`

    expect((await ids([claw])).filter((id) => id.startsWith(claw))).toEqual([
      claw,
      `${claw}.effects[0]`,
      damage,
      `${damage}.bonuses[0]`
    ])
  })

  it('lets an entry be removed from its row, on a list box and on the box of a feature', async () => {
    const claw = featureAt('Claw')
    const graph = await graphOf(new Set([getOpenKey(claw)]))
    const removalOf = (boxId: string, rowId: string) =>
      graph.find((node) => node.id === boxId)?.rows.find((row) => row.id === rowId)?.removal

    expect(removalOf('features', claw)).toMatchObject({ fieldName: 'features' })
    expect(removalOf(claw, `${claw}.effects[0]`)).toMatchObject({
      fieldName: `${claw}.effects`,
      rowIndex: 0
    })
  })

  it('names the entries of a list on the phone only once the list is opened, each closed', async () => {
    expect(await underFeatures([])).toEqual([])

    // What opens the list opens no feature: each is a line in the state of its row on the canvas.
    expect(await underFeatures(['features'])).toEqual(
      adultBlackDragon.features.map((feature) => ({ name: feature.label, box: undefined }))
    )
  })

  it('shows on the phone what the canvas shows under the one feature that is opened', async () => {
    const claw = featureAt('Claw')
    const chain = (await ids([claw])).filter((id) => id.startsWith(claw))

    const lines = await underFeatures(['features', claw])

    expect(lines.flatMap(({ box }) => box ?? [])).toEqual(chain)
    expect(lines.filter(({ box }) => !box).map(({ name }) => name)).toEqual(
      adultBlackDragon.features.flatMap(({ label }) => (label === 'Claw' ? [] : [label]))
    )
  })
})
