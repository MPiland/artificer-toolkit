import { style } from '@vanilla-extract/css'
import { foundationVars } from '#app/css/foundations.css'
import { app } from '#app/css/layers.css'

/** Spans the turn-order row, below the initiative, name and health columns. */
export const root = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: foundationVars.space[2],
      gridColumn: '1 / -1',
      minInlineSize: 0
    }
  }
})

/** Every control here is a touch target on a tablet at the table. */
export const control = style({
  '@layer': { [app]: { minBlockSize: '2.75rem' } }
})

export const chevron = style({
  '@layer': {
    [app]: {
      transition: `transform ${foundationVars.motion.fast} ease`,
      selectors: { '&[data-opened]': { transform: 'rotate(180deg)' } },
      '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } }
    }
  }
})

export const panel = style({
  '@layer': { [app]: { display: 'grid', gap: foundationVars.space[3] } }
})

export const list = style({
  '@layer': { [app]: { display: 'grid', margin: 0, padding: 0, listStyle: 'none' } }
})

export const item = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) 8.5rem 5.5rem',
      alignItems: 'center',
      gap: foundationVars.space[2],
      paddingBlock: foundationVars.space[1],
      selectors: {
        '& + &': { borderBlockStart: `1px solid ${foundationVars.color.border.subtle}` }
      }
    }
  }
})

export const droppedName = style({
  '@layer': {
    [app]: { color: foundationVars.color.text.secondary, textDecorationLine: 'line-through' }
  }
})
