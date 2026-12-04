import { style } from '@vanilla-extract/css'
import { foundationVars, media } from '#app/css/foundations.css'
import { app } from '#app/css/layers.css'

export const notice = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      gap: foundationVars.space[3],
      padding: `${foundationVars.space[3]} ${foundationVars.space[4]}`,
      border: `1px solid ${foundationVars.color.border.subtle}`,
      borderRadius: foundationVars.radius.md,
      background: foundationVars.color.surface.subtle,
      color: foundationVars.color.text.secondary,
      '@media': { [media.mobile]: { flexDirection: 'column', alignItems: 'flex-start' } }
    }
  }
})
