import { keyframes, style } from '@vanilla-extract/css'
import { foundationVars } from '#app/css/foundations.css'
import { app } from '#app/css/layers.css'

// Never fully transparent: the card is readable from its first frame.
const appear = keyframes({ from: { opacity: 0.2 }, to: { opacity: 1 } })

export const card = style({
  '@layer': {
    [app]: {
      position: 'absolute',
      insetInlineStart: 0,
      insetBlockStart: 0,
      zIndex: 3,
      display: 'grid',
      gap: foundationVars.space[2],
      inlineSize: '17rem',
      maxInlineSize: 'calc(100% - 1rem)',
      maxBlockSize: 'calc(100% - 1rem)',
      overflow: 'hidden',
      padding: foundationVars.space[3],
      border: `1px solid ${foundationVars.color.border.strong}`,
      borderRadius: foundationVars.radius.md,
      background: foundationVars.color.surface.panel,
      color: foundationVars.color.text.primary,
      boxShadow: foundationVars.shadow.floatingControl,
      fontVariantNumeric: 'tabular-nums',
      overflowWrap: 'anywhere',
      // The pointer passes through to the token, so hovering, dragging and targeting are unchanged.
      pointerEvents: 'none',
      animation: `${appear} 120ms ease-out`,
      '@media': {
        '(prefers-reduced-motion: reduce)': {
          animation: 'none'
        }
      }
    }
  }
})

export const identity = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      gap: foundationVars.space[2],
      minInlineSize: 0
    }
  }
})

export const picture = style({
  '@layer': {
    [app]: {
      flex: '0 0 auto',
      inlineSize: '3.5rem',
      blockSize: '3.5rem',
      borderRadius: foundationVars.radius.md,
      objectFit: 'cover'
    }
  }
})

export const spread = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: foundationVars.space[3]
    }
  }
})

export const stats = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexWrap: 'wrap',
      gap: foundationVars.space[3]
    }
  }
})

export const attacks = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: foundationVars.space[1],
      margin: 0,
      padding: 0,
      paddingBlockStart: foundationVars.space[2],
      borderBlockStart: `1px solid ${foundationVars.color.border.subtle}`,
      listStyle: 'none'
    }
  }
})

export const attackText = style({
  '@layer': {
    [app]: {
      textAlign: 'end'
    }
  }
})
