import { style } from '@vanilla-extract/css'
import { foundationVars, media } from '#app/css/foundations.css'
import { app } from '#app/css/layers.css'

export const panel = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: foundationVars.space[5],
      maxInlineSize: '56rem',
      padding: foundationVars.space[5],
      border: `1px solid ${foundationVars.color.border.subtle}`,
      borderRadius: foundationVars.radius.lg,
      background: foundationVars.color.surface.panel,
      '@media': { [media.mobile]: { padding: foundationVars.space[4] } }
    }
  }
})

export const section = style({
  '@layer': { [app]: { display: 'grid', alignContent: 'start', gap: foundationVars.space[1] } }
})

const rowBase = {
  display: 'grid',
  gap: foundationVars.space[2],
  paddingBlock: foundationVars.space[3],
  borderBlockStart: `1px solid ${foundationVars.color.border.subtle}`
} as const

export const row = style({
  '@layer': {
    [app]: {
      ...rowBase,
      gridTemplateColumns: 'minmax(0, 1fr) minmax(12rem, 20rem)',
      columnGap: foundationVars.space[5],
      alignItems: 'start',
      '@media': { [media.mobile]: { gridTemplateColumns: 'minmax(0, 1fr)' } }
    }
  }
})

export const wideRow = style({
  '@layer': { [app]: { ...rowBase, gridTemplateColumns: 'minmax(0, 1fr)' } }
})

export const rowCopy = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      gap: foundationVars.space[1],
      // Matches a 36px control so the label centres on the first control line.
      minBlockSize: '2.25rem'
    }
  }
})

export const rowLabel = style({
  '@layer': {
    [app]: {
      fontSize: '0.875rem',
      fontWeight: 600,
      color: foundationVars.color.text.primary
    }
  }
})

export const rowControl = style({
  // Grid keeps full-width inputs full width while centring short controls (a switch) on the label.
  '@layer': {
    [app]: { display: 'grid', alignContent: 'center', minInlineSize: 0, minBlockSize: '2.25rem' }
  }
})

export const practiceGrid = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(11rem, 1fr))',
      gap: foundationVars.space[2],
      marginBlockStart: foundationVars.space[2]
    }
  }
})
