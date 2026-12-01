import { style } from '@vanilla-extract/css'
import { foundationVars } from '#css/foundations.css'
import { app } from '#css/layers.css'

export const classSection = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '12px',
      paddingBlock: '4px 16px',
      selectors: {
        '& + &': {
          borderTop: `1px solid ${foundationVars.color.border.subtle}`,
          paddingTop: '20px'
        }
      }
    }
  }
})

export const classHeader = style({
  '@layer': {
    [app]: {
      alignItems: 'center',
      display: 'flex',
      flexWrap: 'wrap',
      gap: '12px',
      justifyContent: 'space-between'
    }
  }
})

export const classIdentity = style({
  '@layer': {
    [app]: {
      alignItems: 'center',
      display: 'flex',
      flexWrap: 'wrap',
      gap: '12px'
    }
  }
})

export const classTitle = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.primary,
      fontSize: '1.25rem',
      fontWeight: 750,
      lineHeight: 1.3,
      margin: 0
    }
  }
})

export const classLevelField = style({
  '@layer': {
    [app]: {
      width: '64px'
    }
  }
})

export const classLevelLabel = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.muted,
      fontSize: foundationVars.typography.bodySm.fontSize,
      fontWeight: foundationVars.fontWeight.semibold,
      marginInlineEnd: '-6px'
    }
  }
})
