import { globalStyle, style } from '@vanilla-extract/css'
import { foundationVars } from '#css/foundations.css'
import { app } from '#css/layers.css'

export const grantedFeatureSection = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '16px'
    }
  }
})

export const grantedFeatureItem = style({
  '@layer': {
    [app]: {
      background: foundationVars.color.surface.panel,
      border: `1px solid ${foundationVars.color.border.subtle}`,
      borderRadius: foundationVars.radius.lg,
      display: 'grid',
      gap: '12px',
      padding: '16px'
    }
  }
})

export const grantedFeatureDetails = style({
  '@layer': {
    [app]: {
      borderTop: `1px solid ${foundationVars.color.border.subtle}`,
      display: 'grid',
      gap: '10px',
      paddingTop: '10px'
    }
  }
})

export const grantedFeatureDetail = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '4px'
    }
  }
})

export const grantedFeatureRow = style({
  '@layer': {
    [app]: {
      borderTop: `1px solid ${foundationVars.color.border.subtle}`,
      display: 'grid',
      gap: '8px',
      paddingBlock: '10px'
    }
  }
})

export const choiceLinks = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '4px',
      listStyle: 'none',
      margin: 0,
      padding: 0
    }
  }
})

export const choiceLinkItem = style({
  '@layer': {
    [app]: {
      alignItems: 'baseline',
      columnGap: '8px',
      display: 'flex',
      flexWrap: 'wrap'
    }
  }
})

export const choiceLinkWarning = style({
  '@layer': { [app]: { color: foundationVars.color.status.warning } }
})

export const choiceLink = style({
  '@layer': {
    [app]: {
      alignItems: 'center',
      display: 'inline-flex',
      fontWeight: foundationVars.fontWeight.semibold,
      overflowWrap: 'anywhere',
      '@media': {
        '(pointer: coarse)': { minHeight: '44px' }
      }
    }
  }
})

/** A feat's choices inside the feature that gives the feat, set off by a rule and not a second card. */
export const givenFeat = style({
  '@layer': {
    [app]: {
      borderTop: `1px solid ${foundationVars.color.border.subtle}`,
      display: 'grid',
      gap: '12px',
      minWidth: 0,
      paddingTop: '12px'
    }
  }
})

export const givenFeatHeader = style({
  '@layer': {
    [app]: {
      alignItems: 'center',
      display: 'flex',
      gap: '4px'
    }
  }
})

export const grantedFeatureHeader = style({
  '@layer': {
    [app]: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: '12px'
    }
  }
})

export const grantedFeatureDescription = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.text.secondary,
      fontSize: '1rem',
      lineHeight: 1.55,
      maxWidth: '72ch',
      textWrap: 'pretty'
    }
  }
})

export const grantedFeatureChoices = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '12px'
    }
  }
})

export const choiceSlotGrid = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '12px',
      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))'
    }
  }
})

export const spellChoiceLists = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '18px'
    }
  }
})

export const spellPickerSection = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '10px'
    }
  }
})

export const spellPickerHeader = style({
  '@layer': {
    [app]: {
      alignItems: 'center',
      display: 'flex',
      gap: '16px',
      justifyContent: 'space-between'
    }
  }
})

export const spellPickerList = style({
  '@layer': {
    [app]: {
      borderBlock: `1px solid ${foundationVars.color.border.subtle}`,
      display: 'grid',
      maxHeight: '420px',
      overflowY: 'auto'
    }
  }
})

export const spellPickerRow = style({
  '@layer': {
    [app]: {
      alignItems: 'center',
      display: 'grid',
      gap: '16px',
      gridTemplateColumns: 'minmax(0, 1fr) auto',
      minHeight: '52px',
      padding: '8px 4px',
      selectors: {
        '& + &': {
          borderTop: `1px solid ${foundationVars.color.border.subtle}`
        }
      }
    }
  }
})

export const spellPickerDetails = style({
  '@layer': {
    [app]: {
      minWidth: 0
    }
  }
})

globalStyle(`${grantedFeatureDescription} p`, {
  margin: 0
})

globalStyle(`${grantedFeatureDescription} p + p`, {
  marginTop: '8px'
})

globalStyle(`${grantedFeatureDescription} ul, ${grantedFeatureDescription} ol`, {
  margin: '8px 0 0',
  paddingLeft: '20px'
})

export const grantSummaryCard = style({
  '@layer': {
    [app]: {
      background: foundationVars.color.surface.subtle,
      border: `1px solid ${foundationVars.color.border.subtle}`,
      borderRadius: foundationVars.radius.lg,
      display: 'grid',
      gap: '10px',
      padding: '16px'
    }
  }
})

export const proficiencyRow = style({
  '@layer': {
    [app]: {
      alignContent: 'center',
      alignItems: 'start',
      display: 'grid',
      gap: '12px',
      gridTemplateColumns: 'minmax(110px, 0.35fr) minmax(0, 1fr)',
      minHeight: '34px',
      '@media': {
        '(max-width: 620px)': {
          alignItems: 'stretch',
          gap: '4px',
          gridTemplateColumns: '1fr'
        }
      }
    }
  }
})

export const proficiencyContent = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '8px',
      minWidth: 0
    }
  }
})

export const requiredMark = style({
  '@layer': {
    [app]: {
      color: foundationVars.color.status.danger
    }
  }
})

export const grantSummaryList = style({
  '@layer': {
    [app]: {
      display: 'grid',
      gap: '4px',
      margin: 0,
      paddingLeft: '20px'
    }
  }
})

/** A feature or proficiency group opened from Review shows which one it is, however it was opened. */
globalStyle(`${grantedFeatureItem}:focus, ${grantedFeatureRow}:focus, ${proficiencyRow}:focus`, {
  borderRadius: foundationVars.radius.lg,
  outline: `2px solid ${foundationVars.color.input.border.focus}`,
  outlineOffset: '2px'
})

/** A row has no padding of its own, so its outline stands clear of the text. */
globalStyle(`${proficiencyRow}:focus`, {
  borderRadius: foundationVars.radius.sm,
  outlineOffset: '6px'
})
