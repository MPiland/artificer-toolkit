import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { writeBlankMeanings } from '@artificer-toolkit/authoring/nodeRuntime'
import { parsePublicationDocument } from '@artificer-toolkit/rules-runtime/authoredPublicationRead'
import { barbarian } from '@artificer-toolkit/source-data/srd/classes/barbarian.js'
import { adultBlackDragon } from '@artificer-toolkit/source-data/srd/creatures/adult-black-dragon.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { authoredFormFactories } from '#forms/factories/authoredFormFactories'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

afterEach(cleanup)

type FormValues = Record<string, unknown>
type MapId = 'class' | 'creature'
const KIND = { class: 'Class', creature: 'Creature' } as const
const PUBLISHED_AS = { class: 'CLASS', creature: 'CREATURE' } as const

async function openCanvas(mapId: MapId, initialValues: FormValues, title: string) {
  const saved: FormValues[] = []
  render(
    <TestRouterProvider>
      <AuthoringCanvasHarness
        initialValues={initialValues}
        mapId={mapId}
        onSave={(value) => saved.push(value)}
        rootKindLabel={KIND[mapId]}
      />
    </TestRouterProvider>
  )
  const user = userEvent.setup()
  await screen.findByRole('group', { name: title }, { timeout: 20_000 })
  const activate = () => user.click(screen.getByRole('button', { name: 'Activate' }))
  return { user, saved, activate }
}

const box = (name: RegExp | string) => screen.findByRole('group', { name }, { timeout: 20_000 })

describe('a stored record on the canvas', () => {
  it.each([
    ['class', barbarian],
    ['creature', adultBlackDragon]
  ] as const)(
    'activates a stored %s as it was stored',
    async (mapId, record) => {
      const { saved, activate } = await openCanvas(
        mapId,
        record as unknown as FormValues,
        record.label
      )
      await activate()
      await waitFor(() => expect(saved).toHaveLength(1), { timeout: 20_000 })
      expect(saved[0]).toEqual(record)
    },
    120_000
  )

  it("names a list's + where other rows follow it on the box and leaves a box's last one bare", async () => {
    await openCanvas(
      'class',
      { ...barbarian, features: barbarian.features!.slice(0, 1) } as unknown as FormValues,
      barbarian.label
    )
    const features = await box(/^Features, detail of/)
    const feature = await box(/Rage, under Features$/)
    const lastLine = (holder: HTMLElement) => [...holder.querySelectorAll('li')].at(-1)

    // The feature's effects are followed by its other rows, so their + says what it adds.
    const addEffect = within(feature).getByRole('button', { name: 'Add effect' })
    expect(addEffect).toHaveTextContent(/^Effect$/)
    expect(addEffect.closest('li')).not.toBe(lastLine(feature))
    // The list of features is the last thing on its box.
    const addFeature = within(features).getByRole('button', { name: 'Add feature' })
    expect(addFeature.textContent).toBe('')
    expect(addFeature.closest('li')).toBe(lastLine(features))
  }, 120_000)
})

describe('a new record on the canvas, from blank to publication', () => {
  async function start(mapId: MapId) {
    const blank = authoredFormFactories[mapId].createEmptyValues({
      systemId: srdSystemRecord.id
    }) as unknown as FormValues
    const canvas = await openCanvas(mapId, blank, KIND[mapId])
    const { user } = canvas
    const type = async (title: RegExp | string, label: RegExp, text: string) =>
      user.type(await within(await box(title)).findByRole('textbox', { name: label }), text)
    const choose = async (title: RegExp | string, label: RegExp, option: RegExp) => {
      await user.click(await within(await box(title)).findByRole('combobox', { name: label }))
      await user.click(await screen.findByRole('option', { name: option }, { timeout: 20_000 }))
    }
    const press = async (title: RegExp | string, name: RegExp | string) =>
      user.click(await within(await box(title)).findByRole('button', { name }))
    /** Activates, and reads the record as publication does. */
    const publish = async () => {
      await canvas.activate()
      await waitFor(() => expect(canvas.saved).toHaveLength(1), { timeout: 20_000 })
      const submitted = authoredFormFactories[mapId].normalizeForSubmit(canvas.saved[0] as never)
      return parsePublicationDocument(
        PUBLISHED_AS[mapId],
        writeBlankMeanings(mapId, { ...JSON.parse(JSON.stringify(submitted)), userId: 'author' })
      )
    }
    const nameFeature = async (name: string) => {
      const feature = /^Feature 1, under Features$/
      await press(feature, 'Basic Info')
      await type(feature, /^name/i, name)
    }
    return { ...canvas, type, choose, press, nameFeature, publish }
  }

  it('publishes a creature with one named feature', async () => {
    const { type, choose, press, nameFeature, publish } = await start('creature')
    await type('Creature', /^name/i, 'Mote')
    await choose('Mote', /^category/i, /^Monster/)
    await choose('Mote', /^size/i, /^Tiny/)
    await type('Mote', /^natural armor bonus/i, '0')
    await type('Mote', /^hit points/i, '3')
    await press('Mote', 'Add features')

    await nameFeature('Flicker')

    expect((await publish()).document).toMatchObject({
      label: 'Mote',
      category: 'MONSTER',
      size: 'TINY',
      hitPoints: 3,
      features: [{ label: 'Flicker' }]
    })
  }, 180_000)

  it('publishes a subclass with one named feature', async () => {
    const { type, choose, press, nameFeature, publish } = await start('class')
    await type('Class', /^name/i, 'Path of Embers')
    await choose('Path of Embers', /^category/i, /^Subclass/)
    await choose('Path of Embers', /^parent class/i, /^Barbarian/)
    await press('Path of Embers', 'Add features')
    await nameFeature('Kindle')

    expect((await publish()).document).toMatchObject({
      label: 'Path of Embers',
      category: 'SUBCLASS',
      parentClassId: barbarian.id,
      features: [{ label: 'Kindle' }]
    })
  }, 180_000)
})
