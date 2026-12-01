import { style } from '@vanilla-extract/css'
import { foundationVars } from '#css/foundations.css'
import { app } from '#css/layers.css'

/**
 * Sheet interaction pattern. A card or row that opens details is a `sheetCard`; its main button is
 * a `sheetPrimaryAction` whose hit area stretches over the whole card, so the card has one hover
 * and one focus state. A control nested in the card (a roll, a stepper, Cast) is a
 * `sheetSecondaryAction`: its own button layered above the stretched area with its own hover and
 * focus ring, so it never also opens the card. Consumers keep their own resets and typography.
 * The primary button must stay `position: static` so its hit area anchors to the card.
 */
export const sheetPrimaryAction = style({
  '@layer': {
    [app]: {
      cursor: 'pointer',
      position: 'static',
      selectors: {
        '&::after': {
          content: '',
          inset: 0,
          position: 'absolute'
        },
        '&:focus-visible': {
          outline: 0
        },
        '&:disabled': {
          cursor: 'default'
        }
      }
    }
  }
})

export const sheetCard = style({
  '@layer': {
    [app]: {
      position: 'relative',
      selectors: {
        [`&:has(${sheetPrimaryAction}:hover:not(:disabled)), &:has(${sheetPrimaryAction}:active:not(:disabled))`]:
          {
            background: foundationVars.color.surface.recessed
          },
        [`&:has(${sheetPrimaryAction}:focus-visible)`]: {
          boxShadow: foundationVars.shadow.focus
        }
      }
    }
  }
})

export const sheetSecondaryAction = style({
  '@layer': {
    [app]: {
      position: 'relative',
      zIndex: 1
    }
  }
})

/**
 * Root of every Sheet surface, including portaled drawers and modals. Browsers show a text
 * caret over plain text; the Sheet shows the arrow instead, because display values are not
 * editable. Text stays selectable. Buttons, links and inputs set their own cursor, which wins
 * over this inherited one.
 */
export const sheetSurface = style({
  '@layer': {
    [app]: {
      cursor: 'default'
    }
  }
})
