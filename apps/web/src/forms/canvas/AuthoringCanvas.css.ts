import { globalStyle, style } from '@vanilla-extract/css'
import { foundationVars } from '../../css/foundations.css.ts'
import { app } from '../../css/layers.css.ts'

const PHONE_QUERY = 'screen and (max-width: 48em)'
const TABLET_QUERY = 'screen and (max-width: 80em)'

const panel = {
  minBlockSize: 0,
  overflow: 'auto',
  padding: foundationVars.space[3],
  border: `1px solid ${foundationVars.color.authoring.border}`,
  borderRadius: foundationVars.radius.md,
  backgroundColor: foundationVars.color.authoring.panel
} as const

const interactive = {
  font: 'inherit',
  color: foundationVars.color.text.primary,
  cursor: 'pointer',
  selectors: {
    '&:focus-visible': {
      outline: `2px solid ${foundationVars.color.accent.focus}`,
      outlineOffset: 2
    },
    '&:disabled': { cursor: 'default', opacity: 0.5 }
  }
} as const

export const workspace = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gridTemplateColumns: '13rem minmax(0, 1fr) 24rem',
      gridTemplateRows: 'minmax(0, 1fr)',
      gap: foundationVars.space[2],
      // Its own height, so a long palette or field list scrolls instead of stretching the canvas.
      blockSize: '100dvh',
      minBlockSize: '32rem',
      padding: foundationVars.space[2],
      boxSizing: 'border-box',
      color: foundationVars.color.text.primary,
      backgroundColor: foundationVars.color.authoring.canvas,
      '@media': {
        [TABLET_QUERY]: {
          gridTemplateColumns: '11rem minmax(0, 1fr)',
          gridTemplateRows: 'minmax(24rem, 3fr) minmax(16rem, 2fr)'
        },
        [PHONE_QUERY]: {
          gridTemplateColumns: 'minmax(0, 1fr)',
          gridTemplateRows: 'auto 22rem auto',
          blockSize: 'auto'
        }
      }
    }
  }
})

export const palette = style({
  '@layer': {
    [app]: {
      ...panel,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'stretch',
      gap: foundationVars.space[2],
      '@media': {
        [TABLET_QUERY]: { gridRow: '1 / -1' },
        [PHONE_QUERY]: { gridRow: 'auto', maxBlockSize: '14rem' }
      }
    }
  }
})

export const paletteList = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexDirection: 'column',
      gap: foundationVars.space[1],
      margin: 0,
      padding: 0,
      listStyle: 'none'
    }
  }
})

export const paletteItem = style({
  '@layer': {
    [app]: {
      ...interactive,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      inlineSize: '100%',
      minBlockSize: '2.75rem',
      padding: `${foundationVars.space[1]} ${foundationVars.space[2]}`,
      textAlign: 'start',
      border: `1px solid ${foundationVars.color.authoring.fieldBorder}`,
      borderRadius: foundationVars.radius.md,
      backgroundColor: foundationVars.color.authoring.field,
      selectors: {
        ...interactive.selectors,
        '&[aria-pressed="true"]': { borderColor: foundationVars.color.accent.focus }
      }
    }
  }
})

export const canvas = style({
  '@layer': {
    [app]: {
      position: 'relative',
      minBlockSize: 0,
      overflow: 'hidden',
      border: `1px solid ${foundationVars.color.authoring.border}`,
      borderRadius: foundationVars.radius.md
    }
  }
})

export const status = style({
  '@layer': {
    [app]: {
      position: 'absolute',
      zIndex: 5,
      insetBlockStart: foundationVars.space[2],
      insetInlineStart: foundationVars.space[2],
      margin: 0,
      padding: `${foundationVars.space[1]} ${foundationVars.space[2]}`,
      fontSize: '0.875rem',
      border: `1px solid ${foundationVars.color.accent.focus}`,
      borderRadius: foundationVars.radius.md,
      backgroundColor: foundationVars.color.authoring.panel,
      // Stays in the accessibility tree while empty so that the next message is announced.
      selectors: { '&:empty': { opacity: 0 } }
    }
  }
})

export const inspector = style({
  '@layer': {
    [app]: {
      ...panel,
      display: 'flex',
      flexDirection: 'column',
      gap: foundationVars.space[3],
      '@media': { [PHONE_QUERY]: { overflow: 'visible' } }
    }
  }
})

export const heading = style({
  '@layer': {
    [app]: { margin: 0, fontSize: '1rem', fontWeight: 700 }
  }
})

export const node = style({
  '@layer': {
    [app]: {
      position: 'relative',
      display: 'flex',
      inlineSize: '100%',
      blockSize: '100%',
      boxSizing: 'border-box',
      border: `1px solid ${foundationVars.color.authoring.fieldBorder}`,
      borderRadius: foundationVars.radius.md,
      backgroundColor: foundationVars.color.authoring.panel,
      transition: 'opacity 150ms ease-out, border-color 150ms ease-out',
      selectors: {
        '&[data-selected]': {
          borderColor: foundationVars.color.accent.focus,
          boxShadow: `inset 0 0 0 1px ${foundationVars.color.accent.focus}`
        },
        '&[data-drop="target"]': {
          borderStyle: 'dashed',
          borderWidth: 2,
          borderColor: foundationVars.color.accent.solid
        },
        '&[data-drop="refused"]': { opacity: 0.35 }
      },
      '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } }
    }
  }
})

export const nodeButton = style({
  '@layer': {
    [app]: {
      ...interactive,
      display: 'flex',
      flex: 1,
      flexDirection: 'column',
      justifyContent: 'center',
      minInlineSize: 0,
      padding: `0 ${foundationVars.space[2]}`,
      textAlign: 'start',
      border: 0,
      borderRadius: foundationVars.radius.md,
      background: 'transparent'
    }
  }
})

export const nodeTitle = style({
  '@layer': {
    [app]: {
      maxInlineSize: '100%',
      overflow: 'hidden',
      fontSize: '0.875rem',
      fontWeight: 600,
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }
})

export const nodeKind = style({
  '@layer': {
    [app]: { fontSize: '0.75rem', color: foundationVars.color.text.muted }
  }
})

export const attach = style({
  '@layer': {
    [app]: {
      ...interactive,
      display: 'flex',
      alignItems: 'center',
      gap: foundationVars.space[1],
      margin: foundationVars.space[1],
      padding: `0 ${foundationVars.space[2]}`,
      fontSize: '0.75rem',
      fontWeight: 600,
      whiteSpace: 'nowrap',
      border: `1px solid ${foundationVars.color.accent.border}`,
      borderRadius: foundationVars.radius.md,
      backgroundColor: foundationVars.color.accent.soft
    }
  }
})

export const handle = style({})

// React Flow's own rules sit in the `xyflow` layer, below `app`; see css/main.css.
globalStyle(`.react-flow__handle.${handle}`, {
  '@layer': { [app]: { opacity: 0, pointerEvents: 'none' } }
})

globalStyle(`${canvas} .react-flow`, {
  '@layer': {
    [app]: {
      vars: {
        '--xy-background-color': foundationVars.color.authoring.canvas,
        '--xy-edge-stroke': foundationVars.color.authoring.fieldBorder
      }
    }
  }
})
