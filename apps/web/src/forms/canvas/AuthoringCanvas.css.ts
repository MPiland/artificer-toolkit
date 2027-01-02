import { globalStyle, style } from '@vanilla-extract/css'
import { foundationVars } from '../../css/foundations.css.ts'
import { app } from '../../css/layers.css.ts'
import { addRow } from '../rendering/AddRowButton.css.ts'
import {
  collectionItem,
  manualOrderingHandle,
  manualOrderingRow,
  shortRows
} from '../rendering/CollectionField.css.ts'
import { nestedShell, wideField } from '../rendering/FormRenderer.css.ts'

const focusRing = {
  '&:focus-visible': {
    outline: `2px solid ${foundationVars.color.accent.tertiarySolid}`,
    outlineOffset: 2
  }
} as const

/**
 * Under a finger, a 28 px control keeps its size and takes a 44 px touch area, and rows grow to hold
 * it. A mouse sees no change.
 */
const touchArea = {
  position: 'relative',
  selectors: { '&::after': { content: '""', position: 'absolute', inset: -8 } }
} as const

export const workspace = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexDirection: 'column',
      inlineSize: '100%',
      blockSize: '100%',
      minBlockSize: 0,
      color: foundationVars.color.text.primary,
      backgroundColor: foundationVars.color.authoring.canvas,
      selectors: {
        // On its own it has no layout to fill, so it takes the window.
        '&[data-standalone]': { blockSize: '100dvh', minBlockSize: '32rem' }
      }
    }
  }
})

export const bar = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: foundationVars.space[3],
      padding: `${foundationVars.space[2]} ${foundationVars.space[4]}`,
      borderBlockEnd: `1px solid ${foundationVars.color.authoring.border}`,
      backgroundColor: foundationVars.color.authoring.header
    }
  }
})

export const barTitle = style({
  '@layer': {
    [app]: {
      minInlineSize: 0,
      margin: 0,
      fontSize: foundationVars.typography.body.fontSize,
      fontWeight: foundationVars.fontWeight.bold,
      lineHeight: 1.4
    }
  }
})

export const barKind = style({
  '@layer': {
    [app]: {
      marginInlineEnd: 'auto',
      fontSize: foundationVars.typography.bodySm.fontSize,
      color: foundationVars.color.text.secondary
    }
  }
})

/** Undo and redo: quiet until there is a step to take, with no filled block while there is none. */
export const barAction = style({
  '@layer': {
    [app]: {
      selectors: { '&[data-disabled]': { backgroundColor: 'transparent' } }
    }
  }
})

/** How much is left before activation, said at the start of the bar. */
export const barProgress = style({
  '@layer': {
    [app]: {
      marginInlineEnd: 'auto',
      fontSize: foundationVars.typography.bodySm.fontSize,
      color: foundationVars.color.text.secondary
    }
  }
})

export const barIssues = style({
  '@layer': {
    [app]: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: foundationVars.space[2],
      minBlockSize: '2.25rem',
      marginInlineEnd: 'auto',
      padding: `0 ${foundationVars.space[3]}`,
      border: `1px solid ${foundationVars.color.accent.solid}`,
      borderRadius: foundationVars.radius.sm,
      background: 'transparent',
      color: foundationVars.color.text.primary,
      font: 'inherit',
      fontSize: foundationVars.typography.bodySm.fontSize,
      cursor: 'pointer',
      selectors: {
        '&[data-failed="true"]': {
          borderColor: foundationVars.color.status.danger,
          color: foundationVars.color.status.danger
        },
        '&:focus-visible': {
          outline: `2px solid ${foundationVars.color.accent.tertiarySolid}`,
          outlineOffset: '2px'
        }
      }
    }
  }
})

globalStyle(`${barIssues} svg[data-open="true"]`, {
  '@layer': { [app]: { transform: 'rotate(180deg)' } }
})

export const issues = style({
  '@layer': {
    [app]: {
      inlineSize: 'min(26rem, 80vw)',
      maxBlockSize: 'min(24rem, 60vh)',
      padding: foundationVars.space[1],
      overflowY: 'auto'
    }
  }
})

export const issueList = style({
  '@layer': { [app]: { margin: 0, padding: 0, listStyle: 'none' } }
})

export const issue = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexDirection: 'column',
      inlineSize: '100%',
      margin: 0,
      padding: `${foundationVars.space[2]} ${foundationVars.space[3]}`,
      border: 0,
      borderRadius: foundationVars.radius.sm,
      background: 'transparent',
      color: foundationVars.color.text.primary,
      font: 'inherit',
      fontSize: foundationVars.typography.bodySm.fontSize,
      textAlign: 'start',
      selectors: {
        'button&': { cursor: 'pointer' },
        'button&:hover': { backgroundColor: foundationVars.color.authoring.header },
        '&:focus-visible': {
          outline: `2px solid ${foundationVars.color.accent.tertiarySolid}`,
          outlineOffset: '-2px'
        }
      }
    }
  }
})

export const issuePlace = style({
  '@layer': {
    [app]: {
      fontSize: foundationVars.typography.caption.fontSize,
      color: foundationVars.color.text.secondary
    }
  }
})

export const canvas = style({
  '@layer': {
    [app]: { position: 'relative', flex: 1, minBlockSize: 0, overflow: 'hidden' }
  }
})

export const node = style({
  '@layer': {
    [app]: {
      position: 'relative',
      inlineSize: '100%',
      boxSizing: 'border-box',
      border: `1px solid ${foundationVars.color.authoring.fieldBorder}`,
      borderRadius: foundationVars.radius.lg,
      backgroundColor: foundationVars.color.authoring.panel,
      transition: `border-color ${foundationVars.motion.fast} ease-out`,
      selectors: {
        // The box is only focused by selecting it, which its border already shows.
        '&:focus-visible': { outline: 'none' },
        '&[data-selected]': {
          borderColor: foundationVars.color.accent.solid
        },
        // A heavier edge that moves nothing.
        '&[data-selected], &[data-selected]:focus-visible': {
          outline: `1px solid ${foundationVars.color.accent.solid}`,
          outlineOffset: -2
        }
      },
      '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } }
    }
  }
})

/** The first line of a box's header: what stands beside the title stays centred on it. */
const headerLine = `calc(2.75rem - 2 * ${foundationVars.space[1]})`
/**
 * A row whose title may run to a second line. Everything else keeps to the first line, and the
 * second line only adds to the height under it.
 */
const firstLineGrid = {
  display: 'grid',
  gridAutoFlow: 'column',
  gridAutoColumns: 'auto',
  gridTemplateRows: `${headerLine} auto`,
  alignItems: 'center'
} as const

export const nodeHeader = style({
  '@layer': {
    [app]: {
      ...firstLineGrid,
      gridTemplateColumns: 'auto minmax(0, 1fr)',
      columnGap: foundationVars.space[2],
      padding: `${foundationVars.space[1]} ${foundationVars.space[3]}`
    }
  }
})

export const titleCell = style({
  '@layer': {
    [app]: {
      ...firstLineGrid,
      gridTemplateColumns: 'minmax(0, auto)',
      justifyContent: 'start',
      columnGap: foundationVars.space[1],
      minInlineSize: 0
    }
  }
})
globalStyle(`${nodeHeader} > *, ${titleCell} > *`, { '@layer': { [app]: { gridRow: 1 } } })
globalStyle(`${nodeHeader} > ${titleCell}`, {
  '@layer': { [app]: { gridRow: '1 / span 2', alignSelf: 'start' } }
})

/** The one way text is cut on the canvas; `AuthoringCanvasText` draws it and shows it whole. */
export const cutText = style({
  '@layer': {
    [app]: {
      display: 'block',
      minInlineSize: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap'
    }
  }
})

export const nodeTitle = style({
  '@layer': {
    [app]: {
      minInlineSize: 0,
      margin: 0,
      fontSize: foundationVars.typography.body.fontSize,
      fontWeight: foundationVars.fontWeight.bold,
      lineHeight: 1.4
    }
  }
})
// A box's title fills its first line when it is one line, and is as tall as its lines when two.
globalStyle(`${titleCell} > ${nodeTitle}`, {
  '@layer': {
    [app]: {
      gridRow: '1 / span 2',
      alignSelf: 'start',
      paddingBlock: `calc((${headerLine} - 1lh) / 2)`
    }
  }
})

/** Text that takes a second line before it is cut. */
export const twoLines = style({
  '@layer': {
    [app]: {
      display: '-webkit-box',
      WebkitBoxOrient: 'vertical',
      WebkitLineClamp: 2,
      whiteSpace: 'normal',
      overflowWrap: 'anywhere'
    }
  }
})

export const partIcon = style({
  '@layer': {
    [app]: {
      flexShrink: 0,
      color: foundationVars.color.text.secondary,
      selectors: {
        '&[data-tone="craft"]': { color: foundationVars.color.accent.solid },
        '&[data-tone="check"]': { color: foundationVars.color.accent.tertiarySolid },
        '&[data-tone="harm"]': { color: foundationVars.color.damage.fire },
        '&[data-tone="help"]': { color: foundationVars.color.status.success },
        '&[data-tone="state"]': { color: foundationVars.color.damage.psychic }
      }
    }
  }
})

export const warningBadge = style({
  '@layer': {
    [app]: {
      flexShrink: 0,
      padding: `0 ${foundationVars.space[2]}`,
      borderRadius: foundationVars.radius.pill,
      fontSize: '0.75rem',
      fontWeight: foundationVars.fontWeight.bold,
      lineHeight: 1.7,
      color: foundationVars.color.status.danger,
      backgroundColor: foundationVars.color.status.dangerSoft
    }
  }
})

export const removeAction = style({
  '@layer': {
    [app]: {
      flexShrink: 0,
      opacity: 0,
      selectors: {
        [`${node}:hover &, ${node}:focus-within &, ${node}[data-selected] &`]: { opacity: 1 }
      },
      '@media': { '(hover: none)': { opacity: 1 }, '(pointer: coarse)': touchArea }
    }
  }
})

export const nodeBody = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexDirection: 'column',
      cursor: 'default',
      selectors: { '&:empty': { display: 'none' } }
    }
  }
})

export const nodeStatus = style({
  '@layer': {
    [app]: {
      margin: 0,
      padding: foundationVars.space[3],
      fontSize: foundationVars.typography.bodySm.fontSize,
      color: foundationVars.color.text.secondary
    }
  }
})

export const nodeProblem = style({
  '@layer': {
    [app]: {
      margin: 0,
      padding: `${foundationVars.space[2]} ${foundationVars.space[3]}`,
      borderBlockStart: `1px solid ${foundationVars.color.status.danger}`,
      fontSize: foundationVars.typography.bodySm.fontSize,
      color: foundationVars.color.status.danger
    }
  }
})

/** The fields typed or chosen in, the only things on a box that look like inputs. */
export const block = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: foundationVars.space[2],
      padding: foundationVars.space[3],
      borderBlockStart: `1px solid ${foundationVars.color.authoring.border}`,
      selectors: { '&:empty': { display: 'none' } }
    }
  }
})

/**
 * One line of a box, the same wherever it is drawn: name, help, what it holds, bin, and at the right
 * the one control that says what the line does.
 */
export const row = style({
  '@layer': {
    [app]: {
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      gap: foundationVars.space[2],
      inlineSize: '100%',
      boxSizing: 'border-box',
      minBlockSize: '2.5rem',
      paddingInline: `${foundationVars.space[3]} ${foundationVars.space[2]}`,
      borderBlockStart: `1px solid ${foundationVars.color.authoring.border}`,
      fontSize: foundationVars.typography.bodySm.fontSize,
      selectors: {
        // Clear of the round controls on the box's border, and of the + set just inside one.
        '&[data-borders="one"]': { paddingInlineEnd: '1.5rem' },
        '&[data-borders="both"]': { paddingInlineEnd: '3.75rem' }
      },
      '@media': { '(pointer: coarse)': { minBlockSize: '2.75rem' } }
    }
  }
})

export const rowLabel = style({
  '@layer': {
    [app]: {
      // Takes the room it needs, and leaves a summary that follows it its share.
      flex: '0 1 auto',
      selectors: { '[data-summarized] > &': { maxInlineSize: '60%' } }
    }
  }
})

export const rowSummary = style({
  '@layer': {
    [app]: {
      flex: 1,
      color: foundationVars.color.text.secondary
    }
  }
})

/** Kept away from the caret, so that opening a row is never a slip from removing it. */
export const rowRemove = style({
  '@layer': {
    [app]: {
      flexShrink: 0,
      marginInlineEnd: foundationVars.space[3],
      '@media': { '(pointer: coarse)': touchArea }
    }
  }
})

export const rowCaret = style({
  '@layer': {
    [app]: {
      display: 'grid',
      flexShrink: 0,
      placeItems: 'center',
      inlineSize: '1.75rem',
      blockSize: '1.75rem',
      padding: 0,
      border: 0,
      borderRadius: foundationVars.radius.md,
      background: 'transparent',
      color: foundationVars.color.text.secondary,
      cursor: 'pointer',
      selectors: {
        ...focusRing,
        '&:hover': { color: foundationVars.color.text.primary },
        '&:disabled': { cursor: 'default', opacity: 0.5 }
      },
      '@media': { '(pointer: coarse)': touchArea }
    }
  }
})

export const chevron = style({
  '@layer': {
    [app]: {
      transition: `transform ${foundationVars.motion.fast} ease-out`,
      selectors: { '&[data-open]': { transform: 'rotate(180deg)' } },
      '@media': { '(prefers-reduced-motion: reduce)': { transition: 'none' } }
    }
  }
})

export const linkAction = style({
  '@layer': {
    [app]: {
      alignSelf: 'flex-start',
      minBlockSize: '2rem',
      marginInline: foundationVars.space[2],
      padding: `0 ${foundationVars.space[1]}`,
      border: 0,
      borderRadius: foundationVars.radius.sm,
      background: 'transparent',
      color: foundationVars.color.text.secondary,
      font: 'inherit',
      fontSize: foundationVars.typography.caption.fontSize,
      cursor: 'pointer',
      selectors: {
        ...focusRing,
        '&:hover': { color: foundationVars.color.text.primary, textDecoration: 'underline' }
      }
    }
  }
})

export const addButton = style({
  '@layer': {
    [app]: {
      position: 'absolute',
      zIndex: 2,
      insetBlockStart: '50%',
      insetInlineEnd: -14,
      display: 'grid',
      placeItems: 'center',
      inlineSize: 28,
      blockSize: 28,
      padding: 0,
      transform: 'translateY(-50%)',
      border: `1px solid ${foundationVars.color.accent.solid}`,
      borderRadius: '50%',
      backgroundColor: foundationVars.color.authoring.canvas,
      color: foundationVars.color.text.accent,
      cursor: 'pointer',
      selectors: {
        ...focusRing,
        '&:hover:not([aria-disabled="true"]), &[aria-expanded="true"]': {
          backgroundColor: foundationVars.color.accent.solid,
          color: foundationVars.color.accent.contrast
        },
        '&:disabled, &[aria-disabled="true"]': { cursor: 'default', opacity: 0.5 }
      },
      // Already placed on the border, so only the area is added.
      '@media': { '(pointer: coarse)': { selectors: touchArea.selectors } }
    }
  }
})

/** Shows and hides the boxes a row leads to: outlined while hidden, filled while they show. */
export const branchButton = style([
  addButton,
  {
    '@layer': {
      [app]: {
        // The ring is heavy enough to read as hollow when the whole canvas is in view.
        borderWidth: 2,
        borderColor: foundationVars.color.accent.tertiarySolid,
        color: foundationVars.color.accent.tertiarySolid,
        selectors: {
          '&:hover, &[data-open]': {
            backgroundColor: foundationVars.color.accent.tertiarySolid,
            color: foundationVars.color.authoring.canvas
          }
        }
      }
    }
  }
])

// Beside a row's branch button, the + stands just inside the border, clear of it.
globalStyle(`.${row}[data-borders="both"] .${addButton}:not(.${branchButton})`, {
  '@layer': { [app]: { insetInlineEnd: 22 } }
})

/** What an open row shows under itself, set in from the row that opened it. */
export const openGroup = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexDirection: 'column',
      paddingInlineStart: foundationVars.space[3],
      selectors: { '&:empty': { display: 'none' } }
    }
  }
})

export const ports = style({
  '@layer': {
    [app]: {
      position: 'relative',
      margin: 0,
      padding: 0,
      listStyle: 'none',
      cursor: 'default'
    }
  }
})

export const port = style({
  '@layer': { [app]: { position: 'relative' } }
})

/**
 * The word between two entries of a list, "or" or "and", in the middle of the line that parts them.
 * It stands for the top border of the row under it.
 */
export const joinRule = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      gap: foundationVars.space[2],
      margin: 0,
      fontSize: foundationVars.typography.caption.fontSize,
      lineHeight: 1.5,
      color: foundationVars.color.text.secondary,
      selectors: {
        '&::before, &::after': {
          content: '""',
          flex: 1,
          borderBlockStart: `1px solid ${foundationVars.color.authoring.border}`
        }
      }
    }
  }
})

globalStyle(`.${joinRule} ~ .${row}, .${joinRule} ~ * .${row}`, {
  '@layer': { [app]: { borderBlockStart: 0 } }
})

/** The dragged row is drawn outside the canvas, so its contents are scaled as the canvas is. */
globalStyle(`${canvas} [data-dnd-dragging]:not([data-dnd-placeholder]) > *`, {
  zoom: 'var(--canvas-zoom)'
})

// Where a dragged row will land: the library keeps a hidden copy there, which an outline marks out.
globalStyle(`${canvas} [data-dnd-placeholder]`, { position: 'relative' })
globalStyle(`${canvas} [data-dnd-placeholder]::after`, {
  content: '""',
  position: 'absolute',
  inset: 0,
  visibility: 'visible',
  border: `1px dashed ${foundationVars.color.text.accent}`,
  borderRadius: foundationVars.radius.sm
})

// An arranged row reads as one line: handle, name, summary, bin and caret. The handle column follows
// its content, so the dragged copy, drawn at the view's scale, keeps the same shape. A box's rows are
// drawn the same on the canvas and in a phone's sheet.
globalStyle(`.${ports} ${manualOrderingRow}`, {
  '@layer': {
    [app]: {
      gridTemplateColumns: 'auto minmax(0, 1fr)',
      gap: 0,
      alignItems: 'center',
      borderBlockStart: `1px solid ${foundationVars.color.authoring.border}`
    }
  }
})
// The handle takes the row's leading room, and the line above belongs to the two of them, so with it
// they stand as tall as a row without a handle.
const underOrderingLine = 'calc(2.5rem - 1px)'
globalStyle(`.${ports} ${manualOrderingRow} ${row}`, {
  '@layer': {
    [app]: { minBlockSize: underOrderingLine, paddingInlineStart: 0, borderBlockStart: 0 }
  }
})
// The word between two entries is their line.
globalStyle(`.${joinRule} ~ ${manualOrderingRow}`, {
  '@layer': { [app]: { borderBlockStart: 0 } }
})

globalStyle(`${canvas} ${manualOrderingHandle}`, {
  '@layer': { [app]: { inlineSize: '1.75rem', minBlockSize: underOrderingLine } }
})

// Every open list is set as closely as an arranged one. A list without handles keeps their room, so
// the chevrons of neighbouring lists line up.
globalStyle(`${canvas} ${collectionItem}`, {
  '@layer': {
    [app]: { gap: 0, paddingBlock: 0, paddingInlineStart: '1.75rem', borderBlockEnd: 0 }
  }
})

globalStyle(`${canvas} ${manualOrderingRow} ${collectionItem}`, {
  '@layer': { [app]: { paddingInlineStart: 0 } }
})

export const menuOptions = style({
  '@layer': {
    [app]: { maxBlockSize: '20rem', overflowY: 'auto' }
  }
})

export const menuOption = style({
  '@layer': {
    [app]: {
      display: 'flex',
      gap: foundationVars.space[2],
      fontSize: foundationVars.typography.bodySm.fontSize
    }
  }
})

// Divides the usual starts from the rest.
export const menuOtherStart = style({
  '@layer': {
    [app]: { borderBlockStart: `1px solid ${foundationVars.color.authoring.border}` }
  }
})

export const menuDescription = style({
  '@layer': {
    [app]: {
      display: 'block',
      fontSize: '0.75rem',
      lineHeight: 1.4,
      color: foundationVars.color.text.secondary
    }
  }
})

/** The keys that do the same as a menu item. */
export const menuKeys = style({
  '@layer': {
    [app]: {
      fontFamily: 'inherit',
      fontSize: '0.75rem',
      color: foundationVars.color.text.secondary
    }
  }
})

export const handle = style({})
/** Where a line enters a box: beside its title, however tall the box is. */
export const entryHandle = style({})
globalStyle(`.react-flow__handle.${entryHandle}`, { top: 22 })

/** Holds the form renderer, whose section panel and heading the node replaces with its own. */
export const fields = style({
  '@layer': { [app]: { inlineSize: '100%' } }
})

// A table's own + row runs edge to edge like every other list's, past the padding around the
// inputs, and ends the box where the table is the last thing on it.
globalStyle(`${block} ${shortRows} > ${addRow}`, {
  '@layer': {
    [app]: { inlineSize: 'auto', marginInline: `calc(-1 * ${foundationVars.space[3]})` }
  }
})
globalStyle(`${block} > ${fields}:last-child ${wideField}:last-child > ${shortRows} > ${addRow}`, {
  '@layer': { [app]: { marginBlockEnd: `calc(-1 * ${foundationVars.space[3]})` } }
})

// A group inside a list's item reads as that item's own fields: no box inside the box.
globalStyle(`${fields} ${nestedShell}`, { '@layer': { [app]: { border: 0, padding: 0 } } })

globalStyle(`${fields} > [data-section-surface]`, {
  '@layer': { [app]: { border: 0, backgroundColor: 'transparent' } }
})

// Unlayered to match the renderer's own section rules, which it would otherwise lose to.
globalStyle(`${fields} > [data-section-surface] > section`, { padding: 0 })
globalStyle(`${fields} > [data-section-surface] > section > div:first-child`, { display: 'none' })

// Half a node is too narrow for chips, and a longer choice should end in an ellipsis.
globalStyle(`${fields} .mantine-MultiSelect-root, ${fields} div:has(> .mantine-MultiSelect-root)`, {
  '@layer': { [app]: { gridColumn: '1 / -1' } }
})
// A switch carries its whole question beside it.
globalStyle(`${fields} .mantine-Switch-root, ${fields} div:has(> .mantine-Switch-root)`, {
  '@layer': { [app]: { gridColumn: '1 / -1' } }
})
globalStyle(`${fields} input`, { '@layer': { [app]: { textOverflow: 'ellipsis' } } })

// React Flow's own rules sit in the `xyflow` layer, below `app`; see css/main.css.
globalStyle(`.react-flow__handle.${handle}`, {
  '@layer': { [app]: { opacity: 0, pointerEvents: 'none' } }
})

globalStyle(`${canvas} .react-flow`, {
  '@layer': {
    [app]: {
      vars: {
        '--xy-background-color': foundationVars.color.authoring.canvas,
        '--xy-background-pattern-color': foundationVars.color.authoring.border,
        '--xy-edge-stroke': foundationVars.color.authoring.fieldBorder
      }
    }
  }
})

/** A line of the selected box's branch: the selected outline's colour, and heavier to tell apart without it. */
export const selectionLine = style({
  '@layer': {
    [app]: {
      vars: {
        '--xy-edge-stroke': foundationVars.color.accent.solid,
        '--xy-edge-stroke-width': '2'
      }
    }
  }
})

// A choice alone in its row has no neighbour to share it with, so it is not cut to half.
// Its hidden input is the only thing after it.
globalStyle(`${fields} .mantine-Select-root:first-child:has(+ input[type="hidden"]:last-child)`, {
  '@layer': { [app]: { gridColumn: '1 / -1' } }
})

// An empty required control looks the same whatever it is: a dashed border and its note on the
// bottom edge, orange while it needs a value and red once activation was refused.
const mark = (state: 'needed' | 'failed') => `[data-required-note="${state}"]`
const fieldRoots = [`${fields} .mantine-InputWrapper-root`, `${fields} .mantine-Switch-root`]
const controls = ['.mantine-Input-input', '.mantine-Switch-track']

for (const [state, color] of [
  ['needed', foundationVars.color.accent.solid],
  ['failed', foundationVars.color.status.danger]
] as const) {
  globalStyle(
    fieldRoots
      .flatMap((root) => controls.map((control) => `${root}:has(${mark(state)}) ${control}`))
      .join(', '),
    { '@layer': { [app]: { border: `1px dashed ${color}` } } }
  )
}

// The control primitives set their own border color, which hides every other error.
globalStyle(
  `${fields} .mantine-Input-input[aria-invalid="true"], ${fields} .mantine-Input-input:has([aria-invalid="true"])`,
  { '@layer': { [app]: { borderColor: foundationVars.color.status.danger } } }
)

// Out of the flow, so that neither state moves the control or what follows it.
globalStyle(fieldRoots.map((root) => `${root}:has([data-required-note])`).join(', '), {
  '@layer': { [app]: { position: 'relative' } }
})
globalStyle(
  `${fields} .mantine-InputWrapper-description:has([data-required-note]), ${fields} .mantine-InputWrapper-error:has([data-required-note])`,
  { display: 'contents' }
)
globalStyle(
  `${fields} .mantine-InputWrapper-root:has([data-required-note]) .mantine-Input-wrapper`,
  {
    marginBlock: 0
  }
)

// The connector rows and the ask for any one result draw their border inside themselves.
globalStyle(`.${row}[data-missing]::before, .${ports}[data-missing]::before`, {
  '@layer': {
    [app]: {
      content: '""',
      position: 'absolute',
      inset: `${foundationVars.space[1]} 1.75rem ${foundationVars.space[1]} ${foundationVars.space[2]}`,
      border: `1px dashed ${foundationVars.color.accent.solid}`,
      borderRadius: foundationVars.radius.md,
      pointerEvents: 'none'
    }
  }
})
globalStyle(`.${row}[data-missing="failed"]::before, .${ports}[data-missing="failed"]::before`, {
  '@layer': { [app]: { borderColor: foundationVars.color.status.danger } }
})

globalStyle(`${canvas} [data-required-note]`, {
  '@layer': {
    [app]: {
      position: 'absolute',
      insetBlockEnd: 0,
      insetInlineEnd: foundationVars.space[2],
      transform: 'translateY(50%)',
      zIndex: 1,
      paddingInline: foundationVars.space[1],
      backgroundColor: foundationVars.color.authoring.panel,
      color: foundationVars.color.text.accent,
      fontSize: '0.6875rem',
      fontWeight: foundationVars.fontWeight.medium,
      lineHeight: 1.2,
      // No wider than its control, so that two notes side by side never run into each other.
      maxInlineSize: `calc(100% - 2 * ${foundationVars.space[2]})`,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      pointerEvents: 'none'
    }
  }
})
globalStyle(`${canvas} ${mark('failed')}`, {
  '@layer': { [app]: { color: foundationVars.color.status.danger } }
})
globalStyle(`.${row} > [data-required-note], .${ports} > li > [data-required-note]`, {
  '@layer': {
    [app]: { insetBlockEnd: foundationVars.space[1], insetInlineEnd: '2.25rem' }
  }
})

/** The bar over a phone's screens: the record's name and state, then what is done to the record. */
export const phoneBar = style([
  bar,
  { '@layer': { [app]: { gap: foundationVars.space[1], paddingInline: foundationVars.space[3] } } }
])

export const phoneBarName = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flex: 1,
      flexDirection: 'column',
      minInlineSize: 0,
      marginInlineEnd: foundationVars.space[1]
    }
  }
})

export const phoneBarState = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      gap: foundationVars.space[1],
      minInlineSize: 0,
      overflow: 'hidden',
      color: foundationVars.color.text.secondary,
      fontSize: foundationVars.typography.caption.fontSize,
      whiteSpace: 'nowrap'
    }
  }
})

/** Under the bar: the way back, then how much is left before activation. */
export const pathBar = style({
  '@layer': {
    [app]: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: foundationVars.space[1],
      minBlockSize: '2.75rem',
      paddingInline: foundationVars.space[1],
      borderBlockEnd: `1px solid ${foundationVars.color.authoring.border}`,
      backgroundColor: foundationVars.color.authoring.header,
      selectors: { '&:empty': { display: 'none' } }
    }
  }
})

export const path = style({
  '@layer': {
    [app]: {
      position: 'relative',
      display: 'flex',
      flex: 1,
      alignItems: 'center',
      minInlineSize: 0
    }
  }
})

export const pathSteps = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flex: 1,
      alignItems: 'center',
      minInlineSize: 0,
      margin: 0,
      padding: 0,
      listStyle: 'none',
      color: foundationVars.color.text.secondary,
      selectors: {
        // The whole path, measured where it cannot be seen, to know whether it fits.
        '&[data-measure]': {
          position: 'absolute',
          flex: 'none',
          insetInlineStart: '2.75rem',
          visibility: 'hidden',
          pointerEvents: 'none'
        }
      }
    }
  }
})

export const pathStepItem = style({
  '@layer': {
    [app]: {
      display: 'flex',
      flexShrink: 0,
      alignItems: 'center',
      // Only the step nearest the screen gives way, and is cut before it pushes anything out.
      selectors: { '&:last-child': { flexShrink: 1, minInlineSize: 0 } }
    }
  }
})

export const pathStep = style({
  '@layer': {
    [app]: {
      minInlineSize: '2.75rem',
      maxInlineSize: '100%',
      minBlockSize: '2.75rem',
      padding: `0 ${foundationVars.space[1]}`,
      overflow: 'hidden',
      border: 0,
      borderRadius: foundationVars.radius.sm,
      background: 'transparent',
      color: foundationVars.color.text.primary,
      font: 'inherit',
      fontSize: foundationVars.typography.bodySm.fontSize,
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      selectors: {
        '&:focus-visible': {
          outline: `2px solid ${foundationVars.color.accent.tertiarySolid}`,
          outlineOffset: -2
        }
      }
    }
  }
})

// The first step follows the back arrow, and nothing it would be set apart from.
globalStyle(`${pathStepItem}:first-child > svg`, { '@layer': { [app]: { display: 'none' } } })

// The sign for the whole path stands at the middle of its button, level with the text beside it.
globalStyle(`${pathStep} > svg`, {
  '@layer': { [app]: { display: 'block', marginInline: 'auto' } }
})

/** A step in the list of the whole path, which is where the reader is when it is marked. */
export const pathListStep = style({
  '@layer': {
    [app]: {
      minBlockSize: '2.75rem',
      selectors: { '&[aria-current]': { fontWeight: foundationVars.fontWeight.bold } }
    }
  }
})

/** The boxes a row leads to when there are several, each a row of its own under it. */
export const rowParts = style({
  '@layer': {
    [app]: {
      margin: 0,
      padding: 0,
      listStyle: 'none',
      backgroundColor: foundationVars.color.authoring.header
    }
  }
})

/** One box of the tree as a phone's whole screen, scrolled by itself under the bars. */
export const screen = style({
  '@layer': {
    [app]: {
      flex: 1,
      minBlockSize: 0,
      overflowY: 'auto',
      overscrollBehavior: 'contain',
      backgroundColor: foundationVars.color.authoring.panel
    }
  }
})

/** Takes the focus as its screen is reached, which is said and not drawn. */
export const screenTitle = style({
  '@layer': { [app]: { selectors: { '&:focus': { outline: 'none' } } } }
})

/** Marks the button of a row that goes to the box the row leads to. */
export const rowJump = style({
  '@layer': { [app]: { color: foundationVars.color.accent.tertiarySolid } }
})

// A finger needs more room than a pointer: a screen's controls are at least 44 px each way.
globalStyle(`${screen} input, ${screen} [role="combobox"]`, {
  '@layer': { [app]: { minBlockSize: '2.75rem' } }
})
globalStyle(`${screen} ${rowCaret}, ${screen} ${rowRemove}, ${screen} ${removeAction}`, {
  '@layer': { [app]: { minInlineSize: '2.75rem', minBlockSize: '2.75rem' } }
})
// No box stands to the right of a screen, so the round + sits in its row, in one column with the
// carets, and not on the border. It keeps its size on the canvas and takes a finger around it.
globalStyle(`${screen} ${addButton}`, {
  '@layer': {
    [app]: { inset: 'auto', flexShrink: 0, marginInline: '0.5rem', transform: 'none' }
  }
})
globalStyle(`${screen} ${addButton}::after`, {
  '@layer': { [app]: { content: '""', position: 'absolute', inset: '-0.5rem' } }
})
globalStyle(`${screen} ${row}`, {
  '@layer': { [app]: { minBlockSize: '2.75rem', paddingInlineEnd: foundationVars.space[2] } }
})
globalStyle(`${screen} ${addRow}`, { '@layer': { [app]: { minBlockSize: '2.75rem' } } })
// The whole row goes to what it leads to; its other controls stay in reach above that.
globalStyle(`${screen} ${rowJump}::before`, {
  '@layer': { [app]: { content: '""', position: 'absolute', inset: 0 } }
})
globalStyle(`${screen} ${rowJump}`, { '@layer': { [app]: { position: 'static' } } })
globalStyle(`${screen} ${row} button:not(${rowJump})`, {
  '@layer': { [app]: { position: 'relative', zIndex: 1 } }
})
// Nothing on a phone is set in from what it is under: a screen is as wide as the phone.
globalStyle(`${screen} ${openGroup}`, { '@layer': { [app]: { paddingInlineStart: 0 } } })
export const addSheet = style({ '@layer': { [app]: { paddingBlockStart: 0 } } })
// The sheet scrolls as a whole, and its search field spans it.
globalStyle(`${addSheet} ${menuOptions}`, { '@layer': { [app]: { maxBlockSize: 'none' } } })
globalStyle(`${addSheet} .mantine-Combobox-search`, {
  '@layer': { [app]: { inlineSize: '100%' } }
})
globalStyle(`${addSheet} [role="option"], ${addSheet} input`, {
  '@layer': { [app]: { minBlockSize: '2.75rem' } }
})

// The header's buttons stay whole on a narrow screen; the title gives way.
globalStyle(`${bar} button`, { '@layer': { [app]: { flexShrink: 0 } } })
