import { globalStyle, style } from '@vanilla-extract/css'
import { foundationVars } from '../css/foundations.css.ts'
import { app } from '../css/layers.css.ts'

export const marketingRoot = style({
  '@layer': {
    [app]: {
      height: '100dvh',
      overflowX: 'hidden',
      overflowY: 'auto',
      backgroundColor: foundationVars.color.surface.canvas,
      color: foundationVars.color.text.primary
    }
  }
})

export const marketingHeader = style({
  '@layer': {
    [app]: {
      position: 'sticky',
      top: 0,
      zIndex: 20,
      display: 'flex',
      alignItems: 'center',
      gap: foundationVars.space[6],
      minHeight: '56px',
      padding: `0 ${foundationVars.space[12]}`,
      borderBottom: `1px solid ${foundationVars.color.border.subtle}`,
      backgroundColor: foundationVars.color.surface.header,
      '@media': {
        'screen and (max-width: 760px)': {
          padding: `0 ${foundationVars.space[5]}`,
          gap: foundationVars.space[3]
        }
      }
    }
  }
})

export const brandLink = style({
  '@layer': {
    [app]: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: foundationVars.space[3],
      color: foundationVars.color.text.primary,
      fontWeight: 700,
      textDecoration: 'none',
      whiteSpace: 'nowrap'
    }
  }
})

export const logoMark = style({
  '@layer': {
    [app]: {
      width: '32px',
      height: '32px',
      color: foundationVars.color.accent.solid
    }
  }
})

export const desktopNav = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
      flex: 1,
      gap: foundationVars.space[6],
      '@media': {
        'screen and (max-width: 760px)': {
          display: 'none'
        }
      }
    }
  }
})

export const headerActions = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      gap: foundationVars.space[3],
      '@media': {
        'screen and (max-width: 760px)': {
          marginLeft: 'auto'
        }
      }
    }
  }
})

export const mobileSignInLink = style({
  '@layer': {
    [app]: {
      display: 'none',
      alignItems: 'center',
      minHeight: '44px',
      color: foundationVars.color.text.accent,
      fontSize: '0.875rem',
      fontWeight: 700,
      textDecoration: 'none',
      whiteSpace: 'nowrap',
      transition: `color ${foundationVars.motion.fast} ease`,
      '@media': {
        'screen and (max-width: 760px)': {
          display: 'inline-flex'
        }
      }
    }
  },
  selectors: {
    '&:hover': {
      color: foundationVars.color.icon.hover
    },
    '&:focus-visible': {
      borderRadius: foundationVars.radius.sm,
      outline: `2px solid ${foundationVars.color.accent.solid}`,
      outlineOffset: '3px'
    }
  }
})

export const marketingHeaderThemeToggle = style({
  '@layer': {
    [app]: {
      display: 'inline-flex'
    }
  }
})

globalStyle(`${marketingHeaderThemeToggle} button`, {
  width: '44px',
  height: '44px',
  boxShadow: 'none'
})

globalStyle(`${marketingHeaderThemeToggle} svg`, {
  width: '16px',
  height: '16px'
})

export const navLink = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.secondary,
      fontSize: '0.875rem',
      fontWeight: 500,
      textDecoration: 'none',
      transition: `color ${foundationVars.motion.fast} ease`
    }
  },
  selectors: {
    '&:hover': {
      color: foundationVars.color.text.primary
    }
  }
})

export const primaryLink = style({
  '@layer': {
    [app]: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '44px',
      padding: `0 ${foundationVars.space[5]}`,
      border: `1px solid ${foundationVars.color.button.primary.border}`,
      borderRadius: foundationVars.radius.md,
      backgroundColor: foundationVars.color.button.primary.background,
      color: foundationVars.color.button.primary.text,
      fontSize: '0.875rem',
      fontWeight: 700,
      textDecoration: 'none',
      transition: `background-color ${foundationVars.motion.fast} ease`
    }
  },
  selectors: {
    '&:hover': {
      backgroundColor: foundationVars.color.button.primary.hover
    }
  }
})

export const secondaryLink = style({
  '@layer': {
    [app]: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '44px',
      padding: `0 ${foundationVars.space[5]}`,
      border: `1px solid ${foundationVars.color.border.subtle}`,
      borderRadius: foundationVars.radius.md,
      color: foundationVars.color.text.secondary,
      fontSize: '0.875rem',
      fontWeight: 700,
      textDecoration: 'none'
    }
  },
  selectors: {
    '&:hover': {
      borderColor: foundationVars.color.border.strong,
      color: foundationVars.color.text.primary
    }
  }
})

export const ctaRow = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: foundationVars.space[4]
    }
  }
})

export const productFrame = style({
  '@layer': {
    [app]: {
      overflow: 'hidden',
      width: '100%',
      borderRadius: foundationVars.radius.xl,
      border: `1px solid ${foundationVars.color.border.subtle}`,
      boxShadow: foundationVars.shadow.card,
      backgroundColor: foundationVars.color.surface.recessed
    }
  }
})

export const productImage = style({
  '@layer': {
    [app]: {
      display: 'block',
      width: '100%',
      height: 'auto'
    }
  }
})

export const marketingFooter = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
      flexWrap: 'wrap',
      columnGap: foundationVars.space[6],
      minHeight: '64px',
      padding: `0 ${foundationVars.space[12]}`,
      borderTop: `1px solid ${foundationVars.color.border.subtle}`,
      backgroundColor: foundationVars.color.surface.header,
      color: foundationVars.color.text.secondary,
      fontSize: '0.875rem',
      '@media': {
        'screen and (max-width: 760px)': {
          justifyContent: 'center',
          padding: `0 ${foundationVars.space[5]}`,
          textAlign: 'center'
        }
      }
    }
  }
})

export const footerLink = style({
  '@layer': {
    [app]: {
      display: 'inline-flex',
      alignItems: 'center',
      minHeight: '44px',
      color: foundationVars.color.text.accent,
      fontWeight: 700,
      textDecoration: 'none',
      transition: `color ${foundationVars.motion.fast} ease`
    }
  },
  selectors: {
    '&:hover': { color: foundationVars.color.icon.hover },
    '&:focus-visible': {
      borderRadius: foundationVars.radius.sm,
      outline: `2px solid ${foundationVars.color.accent.solid}`,
      outlineOffset: '2px'
    }
  }
})

globalStyle(`${marketingFooter} p`, {
  margin: 0
})
