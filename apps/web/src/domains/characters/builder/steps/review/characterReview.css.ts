import { globalStyle, style } from '@vanilla-extract/css'
import { foundationVars } from '#css/foundations.css'
import { app } from '#css/layers.css'

export const reviewReadinessHeader = style({
  '@layer': {
    [app]: {
      alignItems: 'start',
      display: 'flex',
      gap: '16px',
      justifyContent: 'space-between'
    }
  }
})

export const reviewReadinessTitle = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.primary,
      fontSize: '1.25rem',
      fontWeight: 750,
      margin: '0 0 4px'
    }
  }
})

export const reviewSummary = style({
  '@layer': {
    [app]: {
      background: foundationVars.color.surface.subtle,
      border: `1px solid ${foundationVars.color.border.subtle}`,
      borderRadius: foundationVars.radius.lg,
      display: 'grid',
      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
      margin: 0,
      '@media': {
        '(max-width: 900px)': {
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))'
        },
        '(max-width: 520px)': {
          gridTemplateColumns: '1fr'
        }
      }
    }
  }
})

export const reviewFact = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '4px',
      padding: '14px 16px'
    }
  }
})

export const reviewBlockers = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '10px'
    }
  }
})

export const reviewBlockerGroup = style({
  '@layer': {
    [app]: {
      border: `1px solid ${foundationVars.color.border.subtle}`,
      borderRadius: foundationVars.radius.lg,
      padding: '12px 14px'
    }
  }
})

export const reviewBlockerTitle = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.primary,
      fontSize: '1rem',
      fontWeight: 700,
      margin: '0 0 8px'
    }
  }
})

export const grantedGroups = style({
  '@layer': { [app]: { display: 'grid', gap: '10px' } }
})

export const grantedCount = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.secondary,
      fontVariantNumeric: 'tabular-nums',
      fontWeight: foundationVars.fontWeight.regular
    }
  }
})

export const grantedSections = style({
  '@layer': {
    [app]: {
      borderTop: `1px solid ${foundationVars.color.border.subtle}`,
      display: 'grid',
      gap: '16px',
      padding: '14px 16px'
    }
  }
})

export const grantedSection = style({
  '@layer': { [app]: { display: 'grid', gap: '4px' } }
})

export const grantedSectionTitle = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.secondary,
      fontSize: '0.75rem',
      fontWeight: foundationVars.fontWeight.semibold,
      margin: 0
    }
  }
})

/** Columns read down, so a list stays in order at every width. */
export const grantedItems = style({
  '@layer': { [app]: { columnGap: '32px', columnWidth: '20rem', margin: 0 } }
})

export const grantedItem = style({
  '@layer': {
    [app]: {
      alignItems: 'baseline',
      breakInside: 'avoid',
      columnGap: '16px',
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      paddingBlock: '3px'
    }
  }
})

/** Quiet, so the choices still missing above stay the loudest thing to act on. */
export const grantedSource = style({
  '@layer': {
    [app]: {
      alignItems: 'center',
      color: foundationVars.color.text.secondary,
      display: 'inline-flex',
      overflowWrap: 'anywhere',
      textDecorationLine: 'underline',
      textDecorationThickness: '1px',
      textUnderlineOffset: '3px',
      ':hover': { color: foundationVars.color.text.primary },
      '@media': {
        '(pointer: coarse)': { minHeight: '44px' }
      }
    }
  }
})

globalStyle(`${grantedItem} dt`, {
  color: foundationVars.color.text.primary,
  overflowWrap: 'anywhere'
})

globalStyle(`${grantedItem} dd`, {
  columnGap: '16px',
  display: 'flex',
  flexWrap: 'wrap',
  margin: 0,
  minWidth: 0
})

globalStyle(`${reviewFact} dt`, {
  color: foundationVars.color.text.secondary,
  fontSize: '0.75rem',
  fontWeight: foundationVars.fontWeight.semibold
})

globalStyle(`${reviewFact} dd`, {
  color: foundationVars.color.text.primary,
  margin: 0
})
