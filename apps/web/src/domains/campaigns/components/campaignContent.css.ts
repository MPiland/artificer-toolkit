import { style } from '@vanilla-extract/css'
import { foundationVars } from '#app/css/foundations.css'
import { app } from '#app/css/layers.css'

const compact = 'screen and (max-width: 48rem)'

export const groupHeader = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      columnGap: foundationVars.space[3]
    }
  }
})

export const shareRow = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: foundationVars.space[2],
      minBlockSize: '2.25rem',
      '@media': { [compact]: { minBlockSize: '2.75rem' } }
    }
  }
})

export const createLinks = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexWrap: 'wrap',
      gap: foundationVars.space[3]
    }
  }
})

export const contentLink = style({
  '@layer': {
    [app]: {
      display: 'inline-flex',
      alignItems: 'center',
      minInlineSize: 0,
      borderRadius: foundationVars.radius.sm,
      color: foundationVars.color.text.accent,
      fontWeight: foundationVars.fontWeight.semibold,
      overflowWrap: 'anywhere',
      ':focus-visible': { outline: 'none', boxShadow: foundationVars.shadow.focus },
      '@media': { [compact]: { minBlockSize: '2.75rem' } }
    }
  }
})
