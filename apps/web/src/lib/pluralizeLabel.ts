/** The plural of a collection's item name; one already ending in "s" is left alone. */
export function pluralizeLabel(label: string): string {
  if (label.endsWith('s')) return label
  if (label.endsWith('y')) return `${label.slice(0, -1)}ies`
  return `${label}s`
}
