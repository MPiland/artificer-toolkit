import { style } from '@vanilla-extract/css'
import { app } from '#css/layers.css'

/**
 * Root of every Sheet surface, including portaled drawers and modals. Browsers show a text
 * caret over plain text; the Sheet shows the arrow instead, because display values are not
 * editable. Text stays selectable. Buttons, links and inputs set their own cursor, which wins
 * over this inherited one.
 */
export const sheetSurface = style({
  '@layer': {
    [app]: {
      cursor: 'default'
    }
  }
})
