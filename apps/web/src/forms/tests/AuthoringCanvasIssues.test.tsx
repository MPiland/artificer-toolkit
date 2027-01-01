import '#test/canvasMeasurements'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { AuthoredValidationIssueDto } from '@artificer-toolkit/schema/api/content'
import { AuthoringCanvasIssues } from '#forms/canvas/AuthoringCanvasIssues'
import { AuthoringCanvasHarness } from '#test/AuthoringCanvasHarness'
import { TestRouterProvider } from '#test/TestRouterProvider'

const canvas = (refusedWith: AuthoredValidationIssueDto[] = []) => (
  <TestRouterProvider>
    <AuthoringCanvasHarness
      initialValues={{ label: 'Gloomstalker' }}
      mapId='creature'
      refusedWith={refusedWith}
      rootKindLabel='Creature'
    />
  </TestRouterProvider>
)

describe('what is left on the canvas before activation', () => {
  it.each([
    [1, false, '1 field still needed'],
    [2, false, '2 fields still needed'],
    [1, true, '1 problem to fix'],
    [2, true, '2 problems to fix']
  ])('says %i left (refused: %s) as "%s"', (count, failed, words) => {
    render(
      <TestRouterProvider>
        <AuthoringCanvasIssues
          count={count}
          failed={failed}
          issues={[]}
          onToggle={() => {}}
          opened={false}
        />
      </TestRouterProvider>
    )
    expect(screen.getByRole('button', { name: words })).toBeInTheDocument()
  })

  it('says so when every required field is filled in', () => {
    render(
      <TestRouterProvider>
        <AuthoringCanvasIssues
          count={0}
          failed={false}
          issues={[]}
          onToggle={() => {}}
          opened={false}
        />
      </TestRouterProvider>
    )
    expect(screen.getByText('All required fields filled in')).toBeInTheDocument()
  })
  it('counts what is required, lists it, and leads to a field in a closed part', async () => {
    const user = userEvent.setup()
    render(canvas())
    await screen.findByRole('group', { name: 'Gloomstalker' }, { timeout: 20_000 })

    const count = screen.getByRole('button', { name: /^\d+ fields still needed$/ })
    expect(count).toHaveAttribute('aria-expanded', 'false')
    expect(count).toHaveAttribute('data-failed', 'false')
    const left = Number(count.textContent!.match(/\d+/)![0])
    await user.click(count)

    const list = screen.getByRole('region', { name: count.textContent! })
    const entries = within(list).getAllByRole('button')
    expect(entries).toHaveLength(left)
    // Each entry says which box it is in and which field.
    expect(entries[0]).toHaveTextContent('Gloomstalker')

    const last = entries.at(-1)!
    const label = last.lastElementChild!.textContent!
    await user.click(last)
    await waitFor(() => expect(document.activeElement).toHaveAccessibleName(new RegExp(label, 'i')))
    // The list stays to work through.
    expect(count).toHaveAttribute('aria-expanded', 'true')
  }, 120_000)

  it('opens the list in red after a refused activation, and counts down as fields are filled', async () => {
    const user = userEvent.setup()
    render(
      <TestRouterProvider>
        <AuthoringCanvasHarness initialValues={{}} mapId='creature' rootKindLabel='Creature' />
      </TestRouterProvider>
    )
    await screen.findAllByRole('group', undefined, { timeout: 20_000 })
    const before = Number(
      screen
        .getByRole('button', { name: /^\d+ fields still needed$/ })
        .textContent!.match(/\d+/)![0]
    )

    await user.click(screen.getByRole('button', { name: 'Activate' }))

    const count = await screen.findByRole('button', { name: `${before} problems to fix` })
    expect(count).toHaveAttribute('data-failed', 'true')
    const list = screen.getByRole('region', { name: count.textContent! })
    expect(within(list).getByRole('button', { name: /Name$/ })).toBeInTheDocument()

    await user.type(screen.getByRole('textbox', { name: /^name/i }), 'Gloomstalker')

    expect(
      await screen.findByRole('button', { name: `${before - 1} problems to fix` })
    ).toBeInTheDocument()
    expect(within(list).queryByRole('button', { name: /Name$/ })).toBeNull()
  }, 120_000)

  it('lists what publication refused, also when no box holds it', async () => {
    const user = userEvent.setup()
    const view = render(canvas())
    await screen.findByRole('group', { name: 'Gloomstalker' }, { timeout: 20_000 })
    const left = Number(
      screen
        .getByRole('button', { name: /^\d+ fields still needed$/ })
        .textContent!.match(/\d+/)![0]
    )

    view.rerender(
      canvas([
        { code: 'custom', message: 'A creature needs a size.', path: ['sizeId'] },
        {
          code: 'custom',
          message: 'This record cannot be published yet.',
          path: ['notAField', 3, 'deeper']
        }
      ])
    )

    const count = await screen.findByRole('button', { name: `${left + 2} problems to fix` })
    const list = screen.getByRole('region', { name: count.textContent! })
    expect(within(list).getByText('A creature needs a size.')).toBeInTheDocument()
    // Nothing on the canvas is named by this path: the list
    // still reads it, and leads to the record's box.
    const unplaced = within(list).getByText('This record cannot be published yet.')
    await user.click(unplaced)
    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'Gloomstalker' })).toHaveAttribute(
        'data-selected',
        'true'
      )
    )
  }, 120_000)

  it('says on a box everything publication refused about it, not only the first', async () => {
    const view = render(canvas())
    await screen.findByRole('group', { name: 'Gloomstalker' }, { timeout: 20_000 })

    view.rerender(
      canvas([
        { code: 'custom', message: 'This record cannot be published yet.', path: ['notAField'] },
        { code: 'custom', message: 'It has no owner.', path: ['alsoNotAField', 2] }
      ])
    )

    const box = await screen.findByRole('group', { name: 'Gloomstalker' })
    await waitFor(() => expect(box).toHaveTextContent('This record cannot be published yet.'))
    expect(box).toHaveTextContent('It has no owner.')
  }, 120_000)
})
