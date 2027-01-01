/** One row of a list, from the list's label: "Senses" is a "Sense", and "Classes" is a "Class". */
export function singularLabel(label: string) {
  const trimmed = label.trim()
  if (/ies$/i.test(trimmed)) return `${trimmed.slice(0, -3)}y`
  // A plural adds "es" only after these sounds, so "Senses" and "Uses" keep their own "e".
  if (/(ss|x|ch|sh|[^aeiou\W]us)es$/i.test(trimmed)) return trimmed.slice(0, -2)
  return /(ss|us)$/i.test(trimmed) ? trimmed : trimmed.replace(/s$/i, '')
}
