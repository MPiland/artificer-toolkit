import { style } from '@vanilla-extract/css'
import { app } from '../../../css/layers.css.ts'

export const loadingIndicator = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
      minHeight: '160px',
      flexGrow: 1
    }
  }
})

export const loadingFooter = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
      minHeight: '48px'
    }
  }
})

export const loadingRows = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
      width: '100%',
      minHeight: '160px'
    }
  }
})
