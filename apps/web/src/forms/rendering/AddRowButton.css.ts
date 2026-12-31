import { style } from '@vanilla-extract/css'
import { foundationVars } from '../../css/foundations.css.ts'
import { app } from '../../css/layers.css.ts'

/**
 * A row like the ones over it, with no box of its own: the + in its middle, and beside it the name
 * of what it adds where other rows follow.
 */
export const addRow = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: foundationVars.space[2],
      inlineSize: '100%',
      font: 'inherit',
      fontSize: foundationVars.typography.bodySm.fontSize,
      boxSizing: 'border-box',
      minBlockSize: '2.5rem',
      padding: 0,
      border: 0,
      borderBlockStart: `1px solid ${foundationVars.color.authoring.border}`,
      borderRadius: 0,
      background: 'transparent',
      color: foundationVars.color.text.secondary,
      cursor: 'pointer',
      selectors: {
        '&:focus-visible': {
          outline: `2px solid ${foundationVars.color.accent.tertiarySolid}`,
          outlineOffset: -2
        },
        '&:hover:not(:disabled, [aria-disabled="true"]), &[aria-expanded="true"]': {
          background: foundationVars.color.surface.subtle,
          color: foundationVars.color.text.primary
        },
        '&:disabled, &[aria-disabled="true"]': { cursor: 'default', opacity: 0.5 }
      }
    }
  }
})
