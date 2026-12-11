import { style, type StyleRule } from '@vanilla-extract/css'
import { foundationVars } from '../css/foundations.css.ts'
import { app } from '../css/layers.css.ts'

// Landing page layout (comp F). Spacing, radius and type resolve to the landing page design scale;
// colors, the font and the accent stay on the product tokens. Space tokens used: 1 (4px), 2 (8px),
// 3 (12px), 4 (16px), 6 (24px), 8 (32px), 10 (40px), 12 (48px), 13 (64px), 14 (96px).
const baseCurve = 'cubic-bezier(0.22, 1, 0.36, 1)'
const phone = 'screen and (max-width: 760px)'
const reducedMotion = 'screen and (prefers-reduced-motion: reduce)'

const layered = (rule: StyleRule) => style({ '@layer': { [app]: rule } })

// Named text styles (Heading 1 to Title 2, Body, Button, Caption), sizes from the type scale.
export const heading1 = layered({
  margin: 0,
  fontSize: '3.75rem',
  lineHeight: '60px',
  fontWeight: 600,
  textWrap: 'balance',
  '@media': { [phone]: { fontSize: '1.875rem', lineHeight: '36px' } }
})

export const heading2 = layered({
  margin: 0,
  fontSize: '3rem',
  lineHeight: '48px',
  fontWeight: 600,
  textWrap: 'balance',
  '@media': { [phone]: { fontSize: '1.875rem', lineHeight: '36px' } }
})

export const heading3 = layered({
  margin: 0,
  fontSize: '2.25rem',
  lineHeight: '40px',
  fontWeight: 600,
  textWrap: 'balance',
  '@media': { [phone]: { fontSize: '1.875rem', lineHeight: '36px' } }
})

export const heading5 = layered({
  margin: 0,
  fontSize: '1.5rem',
  lineHeight: '32px',
  fontWeight: 600,
  textWrap: 'balance'
})

export const title2 = layered({
  margin: 0,
  fontSize: '1.125rem',
  lineHeight: '28px',
  fontWeight: 500,
  textWrap: 'pretty'
})

export const body3 = layered({
  margin: 0,
  fontSize: '1rem',
  lineHeight: '24px',
  fontWeight: 400,
  textWrap: 'pretty'
})

export const caption2 = layered({
  margin: 0,
  fontSize: '0.875rem',
  lineHeight: '20px',
  fontWeight: 400
})

const buttonLg: StyleRule = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: foundationVars.space[2],
  minHeight: '44px',
  padding: `${foundationVars.space[2]} ${foundationVars.space[3]}`,
  borderRadius: foundationVars.radius.md,
  fontSize: '1.125rem',
  lineHeight: '28px',
  fontWeight: 600,
  textDecoration: 'none',
  cursor: 'pointer',
  transition: `background-color 300ms ${baseCurve}, border-color 300ms ${baseCurve}, color 300ms ${baseCurve}, transform 300ms ${baseCurve}`,
  '@media': { [reducedMotion]: { transition: `opacity 300ms ${baseCurve}` } }
}

export const primaryButton = style({
  '@layer': {
    [app]: {
      ...buttonLg,
      border: `1px solid ${foundationVars.color.button.primary.border}`,
      backgroundColor: foundationVars.color.button.primary.background,
      color: foundationVars.color.button.primary.text
    }
  },
  selectors: {
    '&:hover': {
      backgroundColor: foundationVars.color.button.primary.hover,
      transform: 'translateY(-1px)'
    },
    '&:active': { transform: 'scale(0.98)' },
    '&:focus-visible': { outline: 'none', boxShadow: foundationVars.shadow.focus }
  }
})

// Stands in for the primary button while public sign-up is off, so the page still offers a way in.
export const secondaryButton = style({
  '@layer': {
    [app]: {
      ...buttonLg,
      border: `1px solid ${foundationVars.color.border.strong}`,
      backgroundColor: 'transparent',
      color: foundationVars.color.text.primary
    }
  },
  selectors: {
    '&:hover': {
      borderColor: foundationVars.color.accent.solid,
      color: foundationVars.color.text.accent,
      transform: 'translateY(-1px)'
    },
    '&:active': { transform: 'scale(0.98)' },
    '&:focus-visible': { outline: 'none', boxShadow: foundationVars.shadow.focus }
  }
})

export const skipLink = style({
  '@layer': {
    [app]: {
      position: 'absolute',
      left: foundationVars.space[4],
      top: foundationVars.space[4],
      zIndex: 40,
      padding: `${foundationVars.space[2]} ${foundationVars.space[3]}`,
      borderRadius: foundationVars.radius.md,
      backgroundColor: foundationVars.color.surface.panel,
      color: foundationVars.color.text.primary,
      fontSize: '0.875rem',
      lineHeight: '20px',
      fontWeight: 600,
      transform: 'translateY(-200%)',
      transition: `transform 300ms ${baseCurve}`
    }
  },
  selectors: {
    '&:focus-visible': {
      transform: 'translateY(0)',
      outline: 'none',
      boxShadow: foundationVars.shadow.focus
    }
  }
})

export const landingPage = layered({ color: foundationVars.color.text.primary })

const sectionBase: StyleRule = {
  display: 'grid',
  justifyItems: 'center',
  gap: foundationVars.space[10],
  padding: `${foundationVars.space[14]} ${foundationVars.space[8]}`,
  '@media': {
    [phone]: {
      gap: foundationVars.space[8],
      padding: `${foundationVars.space[13]} ${foundationVars.space[4]}`
    }
  }
}

export const landingSection = layered(sectionBase)

export const landingSectionRaised = layered({
  ...sectionBase,
  backgroundColor: foundationVars.color.surface.raised
})

export const landingHero = layered({
  display: 'grid',
  justifyItems: 'center',
  gap: foundationVars.space[10],
  maxWidth: '1180px',
  margin: '0 auto',
  padding: `${foundationVars.space[13]} ${foundationVars.space[8]} ${foundationVars.space[13]}`,
  textAlign: 'center',
  '@media': {
    [phone]: {
      gap: foundationVars.space[8],
      padding: `${foundationVars.space[8]} ${foundationVars.space[4]} ${foundationVars.space[10]}`
    }
  }
})

export const landingHeroText = layered({
  display: 'grid',
  justifyItems: 'center',
  gap: foundationVars.space[6],
  width: '100%',
  // Wider than the 680px heading cap so the two lines of the headline break where the sense does.
  maxWidth: '1040px'
})

export const heroTitleLine = layered({
  display: 'block',
  '@media': { [phone]: { display: 'inline' } }
})

export const heroProof = layered({
  margin: 0,
  color: foundationVars.color.text.secondary
})

export const landingHeroFrame = layered({ width: '100%' })

export const taglineText = layered({
  maxWidth: '680px',
  margin: 0,
  textAlign: 'center'
})

export const taglineWord = layered({
  opacity: 0.45,
  transition: `opacity 500ms ${baseCurve}`,
  '@media': { [reducedMotion]: { opacity: 1, transition: 'none' } }
})

export const taglineWordActive = layered({ opacity: 1 })

export const mutedCopy = layered({ color: foundationVars.color.text.secondary })

export const sectionIntro = layered({
  display: 'grid',
  justifyItems: 'center',
  gap: foundationVars.space[4],
  width: '100%',
  maxWidth: '680px',
  textAlign: 'center'
})

export const featureGrid = layered({
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: foundationVars.space[4],
  width: '100%',
  maxWidth: '1080px',
  margin: 0,
  padding: 0,
  listStyle: 'none',
  '@media': { [phone]: { gridTemplateColumns: '1fr' } }
})

export const featureItem = layered({
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  columnGap: foundationVars.space[4],
  rowGap: foundationVars.space[1],
  alignContent: 'start',
  padding: foundationVars.space[6],
  border: `1px solid ${foundationVars.color.border.subtle}`,
  borderRadius: foundationVars.radius.xl,
  backgroundColor: foundationVars.color.surface.panel
})

export const featureIcon = layered({
  gridRow: 'span 2',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '48px',
  height: '48px',
  borderRadius: foundationVars.radius.lg,
  backgroundColor: foundationVars.color.accent.soft,
  color: foundationVars.color.text.accent
})

export const featureCta = layered({ display: 'flex', justifyContent: 'center' })

// One feature: text beside its captures on a wide screen, stacked below 1024px. Every second
// section swaps sides so the page does not repeat one layout.
export const featureRow = layered({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 5fr) minmax(0, 7fr)',
  alignItems: 'center',
  gap: foundationVars.space[10],
  width: '100%',
  maxWidth: '1180px',
  '@media': {
    'screen and (max-width: 1023px)': {
      gridTemplateColumns: 'minmax(0, 1fr)',
      gap: foundationVars.space[8]
    }
  }
})

export const featureMedia = layered({ width: '100%', maxWidth: '960px' })

export const featureRowFlipped = layered({
  '@media': {
    'screen and (min-width: 1024px)': { gridTemplateColumns: 'minmax(0, 7fr) minmax(0, 5fr)' }
  }
})

export const featureText = layered({
  display: 'grid',
  gap: foundationVars.space[4],
  alignContent: 'center',
  textAlign: 'left'
})

export const featureTextFlipped = layered({
  '@media': { 'screen and (min-width: 1024px)': { order: 2 } }
})

// A phone capture over the corner of a desktop capture. Below 1024px the phone comes first and the
// two stack, so neither is cropped or covered.
export const devicePair = layered({
  position: 'relative',
  display: 'grid',
  width: '100%',
  gap: foundationVars.space[6],
  justifyItems: 'center',
  '@media': {
    'screen and (min-width: 1024px)': { display: 'block', paddingBottom: '8%' }
  }
})

export const devicePairDesktop = layered({ width: '100%' })

export const devicePairPhone = layered({
  order: -1,
  width: 'min(100%, 280px)',
  height: 'auto',
  border: `1px solid ${foundationVars.color.border.subtle}`,
  borderRadius: foundationVars.radius.xl,
  boxShadow: foundationVars.shadow.card,
  backgroundColor: foundationVars.color.surface.recessed,
  '@media': {
    'screen and (min-width: 1024px)': {
      position: 'absolute',
      right: '3%',
      bottom: 0,
      width: '26%'
    }
  }
})

export const faqList = layered({
  display: 'grid',
  width: '100%',
  maxWidth: '760px'
})

export const faqItem = style({
  '@layer': {
    [app]: {
      borderTop: `1px solid ${foundationVars.color.border.subtle}`
    }
  },
  selectors: { '&:last-child': { borderBottom: `1px solid ${foundationVars.color.border.subtle}` } }
})

export const faqQuestion = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: foundationVars.space[4],
      minHeight: '44px',
      padding: `${foundationVars.space[4]} 0`,
      cursor: 'pointer',
      listStyle: 'none',
      fontSize: '1.125rem',
      lineHeight: '28px',
      fontWeight: 500,
      transition: `color 300ms ${baseCurve}`
    }
  },
  selectors: {
    '&::-webkit-details-marker': { display: 'none' },
    '&:hover': { color: foundationVars.color.text.accent },
    '&:active': { transform: 'translateY(1px)' },
    '&:focus-visible': {
      outline: 'none',
      boxShadow: foundationVars.shadow.focus,
      borderRadius: foundationVars.radius.md
    }
  }
})

export const faqChevron = style({
  '@layer': {
    [app]: {
      flexShrink: 0,
      transition: `transform 500ms ${baseCurve}`,
      '@media': { [reducedMotion]: { transition: 'none' } }
    }
  },
  selectors: { [`${faqItem}[open] &`]: { transform: 'rotate(180deg)' } }
})

export const faqAnswer = layered({
  margin: 0,
  paddingBottom: foundationVars.space[4],
  color: foundationVars.color.text.secondary
})

export const finalPanel = layered({
  display: 'grid',
  justifyItems: 'center',
  gap: foundationVars.space[6],
  width: '100%',
  maxWidth: '680px',
  textAlign: 'center'
})

export const reveal = layered({
  width: '100%',
  display: 'grid',
  justifyItems: 'center',
  gap: 'inherit',
  transition: `opacity 700ms ${baseCurve}, transform 700ms ${baseCurve}`
})

export const revealHidden = layered({
  opacity: 0,
  transform: `translateY(${foundationVars.space[8]})`,
  '@media': { [reducedMotion]: { transform: 'none' } }
})
