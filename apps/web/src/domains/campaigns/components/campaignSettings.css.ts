import { style } from '@vanilla-extract/css'
import { foundationVars } from '#app/css/foundations.css'
import { app } from '#app/css/layers.css'

const compact = 'screen and (max-width: 48rem)'

export const overviewStack = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: foundationVars.space[4],
      inlineSize: '100%',
      maxInlineSize: '56rem'
    }
  }
})

export const lifecycleActions = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'flex-start',
      gap: foundationVars.space[4],
      '@media': { [compact]: { flexDirection: 'column', alignItems: 'stretch' } }
    }
  }
})

export const lifecycleAction = style({
  '@layer': {
    [app]: {
      display: 'grid',
      justifyItems: 'start',
      gap: foundationVars.space[1],
      maxInlineSize: '18rem',
      '@media': { [compact]: { justifyItems: 'stretch', maxInlineSize: 'none' } }
    }
  }
})

export const lifecycleButton = style({
  '@layer': {
    [app]: {
      '@media': { [compact]: { minBlockSize: '2.75rem' } }
    }
  }
})

export const denominationGrid = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gridTemplateColumns: 'minmax(7rem, 1fr) minmax(5rem, .5fr) minmax(7rem, .6fr) auto',
      gap: foundationVars.space[2],
      alignItems: 'end',
      '@media': { [compact]: { gridTemplateColumns: '1fr 1fr' } }
    }
  }
})
