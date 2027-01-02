import { notifications } from '@mantine/notifications'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConvexError } from 'convex/values'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AuthoredDraftResult } from '@artificer-toolkit/schema/api/authoredDrafts'
import { barbarian } from '@artificer-toolkit/source-data/srd/classes/barbarian.js'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { media } from '#app/css/foundations.css'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => network
}))

/** The Convex client: the real resolver and normalizer answer its queries, each test its mutations. */
const network = { ...fixtureNodeRuntimeClient, mutation: vi.fn() }

afterEach(() => {
  cleanup()
  notifications.clean()
  network.mutation.mockReset()
})

describe('a refused publication on the canvas, its issues supplied by the test', () => {
  it('opens, selects and explains the restriction that was refused', async () => {
    const restrictions =
      'features[0].effects[0].paths[0].results[0].outcomes[0].grants.modifiers[0].restrictions'
    const refused = {
      code: 'custom',
      message: 'A weapon check needs an attack to check.',
      path: [
        ...['features', 0, 'effects', 0, 'paths', 0, 'results', 0, 'outcomes', 0],
        ...['grants', 'modifiers', 0, 'restrictions', 'groups', 0, 'contexts', 1]
      ]
    }
    // The refused subject has a box of its own, under its restriction's.
    const box = () =>
      document.querySelector<HTMLElement>(
        `[data-canvas-node="${restrictions}.groups[0].contexts[1]"]`
      )
    const canvas = (refusedWith: (typeof refused)[]) => (
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={barbarian as unknown as Record<string, unknown>}
          mapId='class'
          refusedWith={refusedWith}
          rootKindLabel='Class'
        />
      </TestRouterProvider>
    )
    const { rerender } = render(canvas([]))
    await screen.findByRole('group', { name: barbarian.label }, { timeout: 20_000 })
    // Nothing leads the author there until publication names it.
    expect(box()).toBeNull()

    rerender(canvas([refused]))
    await waitFor(() => expect(box()).toHaveAttribute('data-selected', 'true'), {
      timeout: 20_000
    })
    expect(box()).toHaveTextContent(refused.message)
    expect(screen.getByText(`Not activated. ${refused.message}`)).toHaveRole('status')
    // Every box on the way to it was opened, and no other box is selected.
    expect(document.querySelectorAll('[data-canvas-node][data-selected]')).toHaveLength(1)
  }, 120_000)
  it('leaves the author where they are when one refusal of two is settled', async () => {
    const damage = {
      code: 'custom',
      message: 'This damage type cannot be published.',
      path: ['effects', 0, 'paths', 0, 'results', 0, 'outcomes', 0, 'damageTypeId']
    }
    const name = { code: 'custom', message: 'This name is taken.', path: ['label'] }
    const box = () =>
      document.querySelector<HTMLElement>(
        '[data-canvas-node="effects[0].paths[0].results[0].outcomes[0]"]'
      )
    const canvas = (refusedWith: (typeof damage)[]) => (
      <TestRouterProvider>
        <AuthoringCanvasHarness initialValues={{ ...fireball }} refusedWith={refusedWith} />
      </TestRouterProvider>
    )
    const { rerender } = render(canvas([]))
    await screen.findByRole('group', { name: fireball.label }, { timeout: 30_000 })
    rerender(canvas([damage, name]))
    await waitFor(() => expect(box()).toHaveAttribute('data-selected', 'true'), {
      timeout: 30_000
    })
    const damageType = within(box()!).getByRole('combobox', { name: /^damage type/i })
    await waitFor(() => expect(damageType).toHaveFocus())

    rerender(canvas([name]))

    await waitFor(() => expect(box()).not.toHaveTextContent(damage.message))
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(damageType).toHaveFocus()
    expect(box()).toHaveAttribute('data-selected', 'true')
  }, 120_000)
})

describe('a publication the server refuses, activated from the canvas', () => {
  const refused = {
    code: 'custom',
    message: 'This damage type cannot be published.',
    path: ['effects', 0, 'paths', 0, 'results', 0, 'outcomes', 0, 'damageTypeId']
  }
  const draft: AuthoredDraftResult = {
    subjectKind: 'SPELL',
    subjectId: '00000000-0000-4000-8000-0000000000c1',
    systemId: fireball.systemId,
    publicId: 'public-id',
    userId: 'owner',
    label: fireball.label,
    status: 'DRAFT',
    draftState: 'DRAFT_ONLY',
    baseActiveUpdatedAt: null,
    updatedAt: '2026-09-04T12:00:00.001Z',
    payload: fireball
  }
  /** Fireball as a new spell, whose draft saves and whose publication the server then refuses. */
  const renderRefusedFireball = () => {
    network.mutation
      .mockResolvedValueOnce(draft)
      .mockRejectedValueOnce(new ConvexError({ code: 'PUBLICATION_INVALID', issues: [refused] }))
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness
          initialValues={{ ...fireball }}
          session={{
            domain: 'spell',
            mode: 'create',
            data: { system: null, systems: [{ id: fireball.systemId }] }
          }}
        />
      </TestRouterProvider>
    )
  }

  it('selects and explains the box the refusal names', async () => {
    const box = () =>
      document.querySelector<HTMLElement>(
        '[data-canvas-node="effects[0].paths[0].results[0].outcomes[0]"]'
      )
    renderRefusedFireball()
    await screen.findByRole('group', { name: fireball.label }, { timeout: 30_000 })
    expect(box()).not.toHaveAttribute('data-selected')
    expect(screen.queryByText(`Not activated. ${refused.message}`)).toBeNull()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Activate' }))

    await waitFor(() => expect(box()).toHaveAttribute('data-selected', 'true'), {
      timeout: 30_000
    })
    expect(network.mutation).toHaveBeenCalledTimes(2)
    const damageType = within(box()!).getByRole('combobox', { name: /^damage type/i })
    await waitFor(() => expect(damageType).toHaveFocus())
    expect(damageType).toBeInvalid()
    expect(box()).toHaveTextContent(refused.message)
    expect(screen.getByText(`Not activated. ${refused.message}`)).toHaveRole('status')
    expect(document.querySelectorAll('[data-canvas-node][data-selected]')).toHaveLength(1)
  }, 120_000)

  const status = () => screen.queryByText(`Not activated. ${refused.message}`)
  const refuseDamage = async () => {
    const user = userEvent.setup()
    renderRefusedFireball()
    await screen.findByRole('group', { name: fireball.label }, { timeout: 30_000 })
    const box = () =>
      document.querySelector<HTMLElement>(
        '[data-canvas-node="effects[0].paths[0].results[0].outcomes[0]"]'
      )
    return { user, box }
  }

  it('says no more of an entry once it is removed', async () => {
    const { user, box } = await refuseDamage()
    await user.click(screen.getByRole('button', { name: 'Activate' }))
    await waitFor(() => expect(status()).toBeInTheDocument(), { timeout: 30_000 })

    await user.click(within(box()!).getByRole('button', { name: /^remove damage/i }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' })
    )

    await waitFor(() => expect(status()).toBeNull())
    expect(screen.queryByText(refused.message)).toBeNull()
    expect(screen.queryByRole('button', { name: /1 problem to fix/i })).toBeNull()
  }, 120_000)

  it('says no more of a value once a step back has changed it', async () => {
    const { user, box } = await refuseDamage()
    const damageType = () => within(box()!).getByRole('combobox', { name: /^damage type/i })
    await user.click(damageType())
    await user.click(await screen.findByRole('option', { name: 'Cold' }))
    await user.click(screen.getByRole('button', { name: 'Activate' }))
    await waitFor(() => expect(status()).toBeInTheDocument(), { timeout: 30_000 })
    expect(box()).toHaveTextContent(refused.message)

    await user.click(screen.getByRole('button', { name: 'Undo' }))

    await waitFor(() => expect(status()).toBeNull())
    expect(box()).not.toHaveTextContent(refused.message)
  }, 120_000)

  it('opens the screen of the refused part on a phone, at the field the refusal names', async () => {
    // The platform is a phone: the screen answers the app's own phone query.
    const matchMedia = window.matchMedia
    const phone = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...matchMedia(query),
      matches: query === media.mobile
    }))
    try {
      renderRefusedFireball()
      await screen.findByRole('region', { name: 'Fireball' }, { timeout: 30_000 })
      expect(screen.queryByRole('region', { name: 'Damage' })).toBeNull()

      await userEvent.setup().click(screen.getByRole('button', { name: 'Activate' }))

      const sheet = await screen.findByRole('region', { name: 'Damage' }, { timeout: 30_000 })
      expect(network.mutation).toHaveBeenCalledTimes(2)
      const damageType = within(sheet).getByRole('combobox', { name: /^damage type/i })
      await waitFor(() => expect(damageType).toHaveFocus())
      expect(damageType).toBeInvalid()
      expect(sheet).toHaveTextContent(refused.message)
      expect(screen.getByText(`Not activated. ${refused.message}`)).toHaveRole('status')
    } finally {
      phone.mockRestore()
    }
  }, 120_000)
})
