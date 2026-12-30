import { createVar, fallbackVar, globalStyle, style, styleVariants } from '@vanilla-extract/css'
import { foundationVars } from '#app/css/foundations.css'
import { app } from '#app/css/layers.css'

export const labelHelp = style({
  '@layer': { [app]: { position: 'relative', minInlineSize: 0 } }
})

/** Set where labels sit beside their controls, so the help centres on the control's row. */
export const labelRowSize = createVar()

const overlay = style({
  '@layer': {
    [app]: {
      position: 'absolute',
      insetBlockStart: 0,
      insetInlineStart: 0,
      display: 'flex',
      alignItems: 'center',
      gap: foundationVars.space[1],
      pointerEvents: 'none'
    }
  }
})

export const labelHelpIcon = styleVariants({
  field: [
    overlay,
    {
      '@layer': {
        [app]: { blockSize: fallbackVar(labelRowSize, foundationVars.typography.label.lineHeight) }
      }
    }
  ],
  row: [
    overlay,
    {
      '@layer': {
        [app]: {
          blockSize: '2.5rem',
          // The row's border and padding, so the unseen label lies on the drawn one.
          paddingInlineStart: `calc(${foundationVars.space[2]} + 1px)`,
          fontSize: foundationVars.typography.bodySm.fontSize
        }
      }
    }
  ]
})

export const labelHelpSpacer = style({
  '@layer': { [app]: { visibility: 'hidden', whiteSpace: 'nowrap' } }
})

globalStyle(`${labelHelpSpacer}::before`, { content: 'attr(data-label)' })
globalStyle(`${overlay} > button`, { pointerEvents: 'auto' })

export const toggleHelp = style({
  '@layer': { [app]: { display: 'flex', alignItems: 'center', gap: foundationVars.space[1] } }
})
