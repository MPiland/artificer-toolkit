import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RequiredNote } from '#forms/rendering/RequiredNote'

// jsdom lays nothing out, so the room a note has and the room its text wants are given here.
function layOut(room: number, wanted: (text: string) => number) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(room)
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return wanted(this.textContent ?? '')
  })
}

describe('a required note', () => {
  afterEach(() => vi.restoreAllMocks())

  it('names the field a refused activation wanted when there is room', () => {
    layOut(200, (text) => text.length * 6)
    render(<RequiredNote failed label='Size' />)
    expect(screen.getByText('Size is required.')).toBeInTheDocument()
  })

  it('says only that a value is required when the full refusal does not fit', () => {
    layOut(120, (text) => text.length * 6)
    render(<RequiredNote failed label='Natural Armor Bonus' />)
    expect(screen.getByText('Required.')).toBeInTheDocument()
    expect(screen.queryByText(/Natural Armor Bonus/)).toBeNull()
  })

  it('names another field in full when its refusal fits where the last one did not', () => {
    layOut(120, (text) => text.length * 6)
    const view = render(<RequiredNote failed label='Natural Armor Bonus' />)
    view.rerender(<RequiredNote failed label='Size' />)
    expect(screen.getByText('Size is required.')).toBeInTheDocument()
  })
})
