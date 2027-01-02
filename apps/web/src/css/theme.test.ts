import { darkColorTokens, lightColorTokens } from '@artificer-toolkit/design-system'
import {
  DEFAULT_THEME,
  defaultCssVariablesResolver,
  luminance,
  mergeMantineTheme,
  toRgba
} from '@mantine/core'
import { describe, expect, it } from 'vitest'
import { resolver, theme } from './theme'

const mantineTheme = mergeMantineTheme(DEFAULT_THEME, theme)

/** The colour a translucent tint shows over a surface. */
function over(tint: string, surface: string): string {
  const [front, back] = [toRgba(tint), toRgba(surface)]
  const mix = (channel: 'r' | 'g' | 'b') =>
    Math.round(front[channel] * front.a + back[channel] * (1 - front.a))
  return `rgb(${mix('r')}, ${mix('g')}, ${mix('b')})`
}

function contrast(text: string, background: string): number {
  const [low, high] = [luminance(text), luminance(background)].sort((a, b) => a - b)
  return (high! + 0.05) / (low! + 0.05)
}

describe('red subtle and light buttons', () => {
  const defaults = defaultCssVariablesResolver(mantineTheme)
  const ours = resolver(mantineTheme)
  const surfaces = { dark: darkColorTokens.color.surface, light: lightColorTokens.color.surface }

  it.each(['dark', 'light'] as const)(
    'stay readable on every %s surface, with and without their red tint',
    (scheme) => {
      const variables = new Map(
        Object.entries({ ...defaults.variables, ...defaults[scheme], ...ours[scheme] })
      )
      const color = (name: string): string => {
        const value = variables.get(name)!
        const reference = /^var\((.+)\)$/.exec(value)
        return reference ? color(reference[1]!) : value
      }
      const text = color('--mantine-color-red-light-color')
      for (const surface of Object.values(surfaces[scheme]))
        for (const shown of [
          surface,
          over(color('--mantine-color-red-light'), surface),
          over(color('--mantine-color-red-light-hover'), surface)
        ])
          expect(contrast(text, shown), `${text} on ${shown}`).toBeGreaterThanOrEqual(4.5)
    }
  )
})
