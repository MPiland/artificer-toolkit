/**
 * The first save of a new record moves the author to the record's own address, which draws a new
 * canvas. The one that is saved leaves here what it had open and the box a phone showed, by row id,
 * for the next to pick up. Its undo history is not carried: a new record's values and a stored
 * one's are not the same shape.
 */
type CanvasPlace = { open: ReadonlySet<string>; screen?: string }

let held: CanvasPlace | undefined

export const holdCanvasPlace = (place: CanvasPlace | undefined) => {
  held = place
}

export const readCanvasPlace = () => held
