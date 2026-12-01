import { globalStyle, style } from '@vanilla-extract/css'
import { foundationVars } from '#css/foundations.css'
import { app } from '#css/layers.css'

export const abilityAssignmentGrid = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '12px',
      gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
      '@media': {
        '(max-width: 1100px)': {
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))'
        },
        '(max-width: 700px)': {
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))'
        },
        '(max-width: 420px)': {
          gridTemplateColumns: '1fr'
        }
      }
    }
  }
})

export const abilityRollConfiguration = style({
  '@layer': {
    [app]: {
      maxWidth: '320px'
    }
  }
})

export const abilityAssignmentSlot = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '8px',
      '@media': {
        '(max-width: 1100px)': {
          background: foundationVars.color.surface.panel,
          border: `1px solid ${foundationVars.color.border.subtle}`,
          borderRadius: foundationVars.radius.md,
          padding: '10px'
        }
      }
    }
  }
})

export const hitpointPanel = style({
  '@layer': { [app]: { gap: '18px' } }
})

export const hitpointHeader = style({
  '@layer': {
    [app]: {
      alignItems: 'baseline',
      display: 'flex',
      flexWrap: 'wrap',
      gap: '8px 16px',
      justifyContent: 'space-between'
    }
  }
})

export const hitpointMaximum = style({
  '@layer': {
    [app]: { alignItems: 'baseline', display: 'flex', gap: '8px', margin: 0 }
  }
})

export const hitpointMaximumLabel = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.secondary,
      fontSize: foundationVars.typography.label.fontSize,
      fontWeight: foundationVars.typography.label.fontWeight
    }
  }
})

export const hitpointMaximumValue = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.accent,
      fontSize: foundationVars.typography.heading.fontSize,
      fontVariantNumeric: 'tabular-nums',
      fontWeight: foundationVars.typography.heading.fontWeight,
      lineHeight: foundationVars.typography.heading.lineHeight
    }
  }
})

export const hitpointClass = style({
  '@layer': { [app]: { display: 'grid', gap: '4px' } }
})

export const hitpointClassHeader = style({
  '@layer': {
    [app]: {
      alignItems: 'baseline',
      display: 'flex',
      flexWrap: 'wrap',
      fontSize: foundationVars.typography.label.fontSize,
      gap: '4px 10px'
    }
  }
})

export const hitpointClassName = style({
  '@layer': {
    [app]: { color: foundationVars.color.text.primary, fontWeight: foundationVars.fontWeight.bold }
  }
})

export const hitpointClassSubtotal = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.secondary,
      fontVariantNumeric: 'tabular-nums',
      fontWeight: foundationVars.fontWeight.semibold,
      marginLeft: 'auto'
    }
  }
})

export const hitpointLevels = style({
  '@layer': { [app]: { listStyle: 'none', margin: 0, padding: 0 } }
})

/** A read-only ledger row: aligned columns and hairline rules, with no hover or pointer state. */
export const hitpointLevel = style({
  '@layer': {
    [app]: {
      alignItems: 'center',
      borderTop: `1px solid ${foundationVars.color.border.subtle}`,
      display: 'grid',
      gap: '4px 16px',
      gridTemplateAreas: '"level breakdown gain"',
      gridTemplateColumns: 'minmax(7rem, 1fr) minmax(0, 2fr) minmax(4.5rem, auto)',
      minHeight: '44px',
      padding: '8px 0',
      '@media': {
        '(max-width: 560px)': {
          gridTemplateAreas: '"level gain" "breakdown breakdown"',
          gridTemplateColumns: 'minmax(0, 1fr) auto'
        }
      }
    }
  }
})

export const hitpointLevelName = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.primary,
      display: 'grid',
      fontWeight: foundationVars.fontWeight.semibold,
      gridArea: 'level',
      lineHeight: 1.35
    }
  }
})

globalStyle(`${hitpointLevelName} > span + span`, {
  fontSize: foundationVars.typography.caption.fontSize,
  fontWeight: foundationVars.typography.caption.fontWeight
})

/** Die part and modifier sit in fixed columns so modifiers line up across rows. */
export const hitpointBreakdown = style({
  '@layer': {
    [app]: {
      alignItems: 'center',
      color: foundationVars.color.text.primary,
      columnGap: '14px',
      display: 'grid',
      fontVariantNumeric: 'tabular-nums',
      gridArea: 'breakdown',
      gridTemplateColumns: 'minmax(11rem, max-content) auto',
      justifyContent: 'start'
    }
  }
})

export const hitpointRoll = style({
  '@layer': { [app]: { alignItems: 'center', display: 'inline-flex', gap: '8px' } }
})

export const hitpointRollInput = style({
  '@layer': { [app]: { width: '5rem' } }
})

globalStyle(`${hitpointRollInput} input`, {
  '@media': { '(max-width: 560px)': { minHeight: '44px' } }
})

export const hitpointGain = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.primary,
      fontVariantNumeric: 'tabular-nums',
      fontWeight: foundationVars.fontWeight.bold,
      gridArea: 'gain',
      textAlign: 'right'
    }
  }
})
