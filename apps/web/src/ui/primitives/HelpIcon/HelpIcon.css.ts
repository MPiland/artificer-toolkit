import { style } from '@vanilla-extract/css'
import { foundationVars } from '#app/css/foundations.css'
import { app } from '#app/css/layers.css'

export const trigger = style({
  '@layer': {
    [app]: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      // 24px visual target; the pseudo-element below extends the tap area to 44px.
      position: 'relative',
      inlineSize: '1.5rem',
      blockSize: '1.5rem',
      padding: 0,
      border: 0,
      borderRadius: foundationVars.radius.pill,
      background: 'transparent',
      color: foundationVars.color.text.muted,
      cursor: 'pointer',
      transition: `color ${foundationVars.motion.fast} ease`,
      selectors: {
        '&::after': {
          content: '""',
          position: 'absolute',
          inset: '-10px'
        },
        '&:hover': { color: foundationVars.color.text.primary },
        '&:focus-visible': { outline: 'none', boxShadow: foundationVars.shadow.focus }
      }
    }
  }
})

export const icon = style({
  '@layer': { [app]: { inlineSize: '1.125rem', blockSize: '1.125rem' } }
})

export const dropdown = style({
  '@layer': {
    [app]: {
      maxInlineSize: 'calc(100vw - 2rem)',
      padding: foundationVars.space[3],
      fontSize: '0.875rem',
      lineHeight: 1.5,
      color: foundationVars.color.text.secondary
    }
  }
})
