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

export const heroSection = style({
  '@layer': {
    [app]: {
      display: 'grid',
      justifyItems: 'center',
      gap: foundationVars.space[10],
      padding: `${foundationVars.space[12]} ${foundationVars.space[8]} ${foundationVars.space[12]}`,
      maxWidth: '1320px',
      margin: '0 auto',
      textAlign: 'center',
      '@media': {
        'screen and (max-width: 1040px)': {
          gap: foundationVars.space[7],
          padding: `${foundationVars.space[9]} ${foundationVars.space[6]} ${foundationVars.space[10]}`
        },
        'screen and (max-width: 760px)': {
          padding: `${foundationVars.space[6]} ${foundationVars.space[5]} ${foundationVars.space[9]}`
        }
      }
    }
  }
})

export const heroContent = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: foundationVars.space[5],
      justifyItems: 'center',
      alignContent: 'center',
      maxWidth: '780px'
    }
  }
})

export const heroTitle = style({
  '@layer': {
    [app]: {
      maxWidth: '760px',
      margin: 0,
      color: foundationVars.color.text.primary,
      fontSize: 'clamp(3.25rem, 5vw, 4.125rem)',
      fontWeight: 800,
      letterSpacing: '-0.035em',
      lineHeight: 1.04,
      textWrap: 'balance',
      '@media': {
        'screen and (max-width: 1040px)': {
          maxWidth: '680px',
          fontSize: 'clamp(3rem, 8vw, 3.75rem)'
        },
        'screen and (max-width: 760px)': {
          fontSize: 'clamp(2.5rem, 12vw, 2.875rem)'
        }
      }
    }
  }
})

export const heroTitleLong = style({
  '@layer': {
    [app]: {
      maxWidth: '900px',
      fontSize: 'clamp(2.25rem, 4vw, 3.25rem)',
      '@media': {
        'screen and (max-width: 1040px)': {
          fontSize: 'clamp(2.25rem, 7vw, 3rem)'
        },
        'screen and (max-width: 760px)': {
          fontSize: '2rem'
        }
      }
    }
  }
})

export const heroCopy = style({
  '@layer': {
    [app]: {
      maxWidth: '600px',
      margin: 0,
      color: foundationVars.color.text.secondary,
      fontSize: '1.125rem',
      lineHeight: 1.65,
      textWrap: 'pretty'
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

export const heroFrame = style({
  '@layer': {
    [app]: {
      width: '100%',
      maxWidth: '1180px'
    }
  }
})

export const section = style({
  '@layer': {
    [app]: {
      display: 'grid',
      justifyItems: 'center',
      gap: foundationVars.space[8],
      padding: `${foundationVars.space[13]} ${foundationVars.space[12]}`,
      backgroundColor: foundationVars.color.surface.raised,
      scrollMarginTop: '88px',
      '@media': {
        'screen and (max-width: 760px)': {
          padding: `${foundationVars.space[10]} ${foundationVars.space[5]}`
        }
      }
    }
  }
})

export const sectionAlt = style({
  '@layer': {
    [app]: {
      backgroundColor: foundationVars.color.surface.recessed
    }
  }
})

export const sectionHeader = style({
  '@layer': {
    [app]: {
      display: 'grid',
      justifyItems: 'start',
      gap: foundationVars.space[3],
      maxWidth: '840px',
      width: '100%',
      textAlign: 'left',
      '@media': {
        'screen and (max-width: 900px)': {
          justifyItems: 'center',
          textAlign: 'center'
        }
      }
    }
  }
})

export const sectionLabel = style({
  '@layer': {
    [app]: {
      margin: 0,
      color: foundationVars.color.text.accent,
      fontSize: '0.6875rem',
      fontWeight: 700,
      textTransform: 'uppercase'
    }
  }
})

export const sectionTitle = style({
  '@layer': {
    [app]: {
      margin: 0,
      color: foundationVars.color.text.primary,
      fontSize: '2.5rem',
      fontWeight: 800,
      lineHeight: 1.2,
      letterSpacing: '-0.025em',
      textWrap: 'balance',
      '@media': {
        'screen and (max-width: 760px)': {
          fontSize: '2rem'
        }
      }
    }
  }
})

export const sectionCopy = style({
  '@layer': {
    [app]: {
      margin: 0,
      color: foundationVars.color.text.secondary,
      fontSize: '1rem',
      lineHeight: 1.6,
      maxWidth: '72ch',
      textWrap: 'pretty'
    }
  }
})

export const showcaseList = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: foundationVars.space[13],
      width: '100%',
      maxWidth: '1240px',
      '@media': {
        'screen and (max-width: 760px)': {
          gap: foundationVars.space[10]
        }
      }
    }
  }
})

export const showcaseRow = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 0.75fr) minmax(0, 1.25fr)',
      alignItems: 'center',
      gap: foundationVars.space[10],
      '@media': {
        'screen and (max-width: 1040px)': {
          gridTemplateColumns: '1fr',
          gap: foundationVars.space[6]
        }
      }
    }
  }
})

export const showcaseRowReversed = style({
  '@layer': {
    [app]: {
      gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 0.75fr)',
      '@media': {
        'screen and (max-width: 1040px)': {
          gridTemplateColumns: '1fr'
        }
      }
    }
  }
})

export const showcaseText = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: foundationVars.space[4],
      alignContent: 'center'
    }
  }
})

export const showcaseTextReversed = style({
  '@layer': {
    [app]: {
      '@media': {
        'screen and (min-width: 1041px)': {
          order: 2
        }
      }
    }
  }
})

export const showcaseTitle = style({
  '@layer': {
    [app]: {
      margin: 0,
      color: foundationVars.color.text.primary,
      fontSize: '1.875rem',
      fontWeight: 800,
      lineHeight: 1.2,
      letterSpacing: '-0.02em',
      textWrap: 'balance'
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
      backgroundColor: foundationVars.color.surface.recessed,
      '@media': {
        // A phone shows a capture at a size its text can be read, and the frame scrolls sideways.
        'screen and (max-width: 640px)': {
          overflowX: 'auto',
          scrollSnapType: 'x proximity'
        }
      }
    }
  }
})

export const productImage = style({
  '@layer': {
    [app]: {
      display: 'block',
      width: '100%',
      height: 'auto',
      '@media': {
        'screen and (max-width: 640px)': {
          width: '46rem',
          maxWidth: 'none'
        }
      }
    }
  }
})

export const bandSection = style({
  '@layer': {
    [app]: {
      display: 'grid',
      justifyItems: 'center',
      padding: `${foundationVars.space[12]} ${foundationVars.space[8]}`,
      '@media': {
        'screen and (max-width: 760px)': {
          padding: `${foundationVars.space[9]} ${foundationVars.space[5]}`
        }
      }
    }
  }
})

export const bandCopy = style({
  '@layer': {
    [app]: {
      maxWidth: '44rem',
      margin: 0,
      color: foundationVars.color.text.primary,
      fontSize: '1.5rem',
      fontWeight: 750,
      lineHeight: 1.35,
      textAlign: 'center',
      textWrap: 'balance',
      '@media': {
        'screen and (max-width: 760px)': {
          fontSize: '1.25rem'
        }
      }
    }
  }
})

export const threadSection = style({
  '@layer': {
    [app]: {
      width: '100%',
      boxSizing: 'border-box'
    }
  }
})

export const threadList = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
      gap: foundationVars.space[6],
      width: '100%',
      maxWidth: '1240px',
      margin: 0,
      padding: 0,
      listStyle: 'none',
      '@media': {
        'screen and (max-width: 900px)': {
          gridTemplateColumns: '1fr',
          gap: foundationVars.space[4]
        }
      }
    }
  }
})

export const threadStep = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: foundationVars.space[3],
      alignContent: 'start',
      paddingTop: foundationVars.space[4],
      borderTop: `1px solid ${foundationVars.color.border.subtle}`,
      color: foundationVars.color.text.primary,
      fontSize: '1.25rem',
      fontWeight: 750,
      lineHeight: 1.3
    }
  }
})

export const threadStepNumber = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.accent,
      fontSize: '0.875rem',
      fontWeight: 700
    }
  }
})

export const audienceList = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      gap: foundationVars.space[10],
      width: '100%',
      maxWidth: '1240px',
      margin: 0,
      '@media': {
        'screen and (max-width: 900px)': {
          gridTemplateColumns: '1fr',
          gap: foundationVars.space[6]
        }
      }
    }
  }
})

export const audienceItem = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: foundationVars.space[3],
      alignContent: 'start',
      paddingTop: foundationVars.space[4],
      borderTop: `1px solid ${foundationVars.color.border.subtle}`
    }
  }
})

export const audienceTitle = style({
  '@layer': {
    [app]: {
      margin: 0,
      color: foundationVars.color.text.primary,
      fontSize: '1.5rem',
      fontWeight: 750
    }
  }
})

export const audienceCopy = style({
  '@layer': {
    [app]: {
      margin: 0,
      color: foundationVars.color.text.secondary,
      fontSize: '1rem',
      lineHeight: 1.6,
      textWrap: 'pretty'
    }
  }
})

export const pricingGrid = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gridTemplateColumns: 'repeat(4, minmax(0, 280px))',
      gap: foundationVars.space[6],
      alignItems: 'stretch',
      '@media': {
        'screen and (max-width: 1100px)': {
          gridTemplateColumns: '1fr',
          width: '100%',
          maxWidth: '420px'
        }
      }
    }
  }
})

export const billingSummary = style({
  '@layer': {
    [app]: {
      margin: 0,
      color: foundationVars.color.text.secondary,
      fontSize: '0.875rem',
      lineHeight: 1.5
    }
  }
})

export const pricingCard = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gridTemplateRows: 'auto auto auto auto auto 1fr auto',
      gap: foundationVars.space[4],
      minHeight: '444px',
      padding: foundationVars.space[6],
      border: `1px solid ${foundationVars.color.border.subtle}`,
      borderRadius: foundationVars.radius.xl,
      backgroundColor: foundationVars.color.surface.panel
    }
  }
})

export const pricingCta = style({
  '@layer': {
    [app]: {
      alignSelf: 'end',
      marginTop: 'auto'
    }
  }
})

export const pricingCardFeatured = style({
  '@layer': {
    [app]: {
      borderColor: foundationVars.color.accent.border,
      boxShadow: foundationVars.shadow.focus
    }
  }
})

export const planBadge = style({
  '@layer': {
    [app]: {
      width: 'fit-content',
      padding: `0.2rem ${foundationVars.space[3]}`,
      borderRadius: foundationVars.radius.pill,
      backgroundColor: foundationVars.color.accent.soft,
      color: foundationVars.color.text.primary,
      fontSize: '0.6875rem',
      fontWeight: 700
    }
  }
})

export const planName = style({
  '@layer': {
    [app]: {
      margin: 0,
      color: foundationVars.color.text.secondary,
      fontSize: '0.875rem'
    }
  }
})

export const planPrice = style({
  '@layer': {
    [app]: {
      margin: 0,
      color: foundationVars.color.text.primary,
      fontSize: '2.75rem',
      fontWeight: 800,
      lineHeight: 1.15
    }
  }
})

export const planFeatureList = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: foundationVars.space[3],
      padding: `${foundationVars.space[4]} 0 0`,
      margin: `${foundationVars.space[3]} 0 0`,
      borderTop: `1px solid ${foundationVars.color.border.subtle}`,
      color: foundationVars.color.text.secondary,
      fontSize: '0.875rem',
      listStyle: 'none'
    }
  }
})

export const finalCta = style({
  '@layer': {
    [app]: {
      display: 'grid',
      justifyItems: 'center',
      padding: `${foundationVars.space[13]} ${foundationVars.space[6]}`,
      textAlign: 'center',
      backgroundColor: foundationVars.color.surface.raised
    }
  }
})

export const finalCtaPanel = style({
  '@layer': {
    [app]: {
      display: 'grid',
      justifyItems: 'center',
      gap: foundationVars.space[5],
      width: 'min(920px, 100%)',
      padding: `${foundationVars.space[12]} ${foundationVars.space[8]}`,
      border: `1px solid ${foundationVars.color.accent.border}`,
      borderRadius: foundationVars.radius.xl,
      backgroundColor: foundationVars.color.surface.panel,
      '@media': {
        'screen and (max-width: 760px)': {
          padding: `${foundationVars.space[8]} ${foundationVars.space[5]}`
        }
      }
    }
  }
})

export const marketingFooter = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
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

globalStyle(`${marketingFooter} p`, {
  margin: 0
})

export const showcaseCopy = style({
  '@layer': {
    [app]: {
      margin: 0,
      color: foundationVars.color.text.secondary,
      fontSize: '1rem',
      lineHeight: 1.6,
      textWrap: 'pretty'
    }
  }
})
