/**
 * The first save of a new record moves the author to the record's own address, which draws a new
 * canvas. The one that is saved leaves here what it had open, by row id, for the next to pick up.
 * Its undo history is not carried: a new record's values and a stored one's are not the same shape.
 */
let held: ReadonlySet<string> | undefined

export const holdOpenCanvasKeys = (open: ReadonlySet<string> | undefined) => {
  held = open
}

export const readOpenCanvasKeys = () => held
