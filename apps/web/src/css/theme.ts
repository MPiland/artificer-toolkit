import { Button, createTheme, CSSVariablesResolver, darken } from '@mantine/core'
import { brandColorScale, foundationVars } from './foundations.css.ts'

export const theme = createTheme({
  primaryColor: 'brand',
  primaryShade: 5,
  colors: {
    brand: [...brandColorScale]
  },
  fontFamily: foundationVars.font.sans,
  headings: {
    fontFamily: foundationVars.font.display,
    fontWeight: '650'
  },
  fontFamilyMonospace: foundationVars.font.mono,
  radius: foundationVars.radius,
  defaultRadius: 'md',
  components: {
    Button: Button.extend({
      vars: (mantineTheme, props) => {
        const standardHeight = {
          '--button-height': props.size == null || props.size === 'sm' ? '40px' : undefined
        }
        const variant = props.variant ?? 'filled'
        const usesPrimaryColor = props.color == null || props.color === mantineTheme.primaryColor
        const button =
          variant === 'filled' && usesPrimaryColor
            ? foundationVars.color.button.primary
            : variant === 'default' && props.color == null
              ? foundationVars.color.button.secondary
              : undefined

        if (!button) return { root: standardHeight }

        return {
          root: {
            ...standardHeight,
            '--button-bg': button.background,
            '--button-hover': button.hover,
            '--button-hover-color': button.text,
            '--button-color': button.text,
            '--button-bd': `1px solid ${button.border}`
          }
        }
      }
    })
  },
  other: {
    border: {
      width: { thin: '1px', wide: '2px' },
      style: 'solid',
      color: foundationVars.color.border.strong
    }
  }
})

export const resolver: CSSVariablesResolver = (mantineTheme) => ({
  variables: {},
  light: {
    '--border-color': foundationVars.color.border.strong,
    '--mantine-color-text': foundationVars.color.text.primary,
    '--mantine-color-dimmed': foundationVars.color.text.secondary,
    '--mantine-color-body': foundationVars.color.surface.canvas,
    '--mantine-color-default-border': foundationVars.color.border.strong,
    '--mantine-color-brand-filled': foundationVars.color.accent.solid,
    '--mantine-color-brand-filled-hover': foundationVars.color.accent.hover,
    '--mantine-color-brand-light-color': foundationVars.color.text.accent,
    '--mantine-color-red-light-color': darken(mantineTheme.colors.red[9], 0.2)
  },
  dark: {
    '--border-color': foundationVars.color.border.strong,
    '--mantine-color-text': foundationVars.color.text.primary,
    '--mantine-color-dimmed': foundationVars.color.text.secondary,
    '--mantine-color-body': foundationVars.color.surface.canvas,
    '--mantine-color-default-border': foundationVars.color.border.strong,
    '--mantine-color-brand-filled': foundationVars.color.accent.solid,
    '--mantine-color-brand-filled-hover': foundationVars.color.accent.hover,
    '--mantine-color-brand-light-color': foundationVars.color.text.accent,
    '--mantine-color-red-light-color': 'var(--mantine-color-red-4)',
    // Mantine's own hover fill is too bright for red text.
    '--mantine-color-red-light-hover': darken(mantineTheme.colors.red[9], 0.42)
  }
})
