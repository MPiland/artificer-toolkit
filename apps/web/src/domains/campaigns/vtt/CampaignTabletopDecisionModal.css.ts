import { style } from '@vanilla-extract/css'
import { app } from '#css/layers.css'

/** Lets an option list reach past the dialog's edge; a short window scrolls the dialog instead. */
export const content = style({
  '@layer': {
    [app]: {
      overflow: 'visible',
      '@media': {
        '(max-height: 719px)': { overflowY: 'auto' }
      }
    }
  }
})
