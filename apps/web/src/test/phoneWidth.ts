/** Import for its effect: every test of the file runs at a phone's width, where authoring is the form. */
import { beforeEach, vi } from 'vitest'
import { media } from '#app/css/foundations.css'

const matchMedia = window.matchMedia

beforeEach(() => {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...matchMedia(query),
    matches: query === media.mobile
  }))
})
