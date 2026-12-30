#!/usr/bin/env node
// Rewrites authored effect paths in TypeScript source to the `results` shape (ADR 0043):
//
//   { selectionKind: 'FIXED', resultBlock: { id, … } }   ->  results: [{ id, order: 1, … }]
//   { selectionKind: 'CHOICE', options: [ … ] }          ->  results: [ … ]
//   { selectionKind: 'ROLL_TABLE' | 'HIT_POINT_TIERS', rows: [ … ] }  ->  results: [ … ]
//   an option, row or tier { …, resultBlock: { … } }     ->  resultBlocks: [{ …, order: 1 }]
//
// It only rewrites object literals it can read in full. Everything else that still names the old
// shape (a spread, a variable, a property read) is listed as unresolved and left for a person.
// A converted file holds nothing the rules match, so a second run changes nothing.
//
//   node scripts/convertEffectPathResults.mjs <dir-or-file>... [--check]
//
// `--check` writes nothing and exits 1 when a file would change or has an unresolved use.
// Delete this script with the stored-data conversion once staging has migrated.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseSync } from 'oxc-parser'

const ENTRY_LISTS = { CHOICE: 'options', ROLL_TABLE: 'rows', HIT_POINT_TIERS: 'rows' }
// A result block sits on a path or on one of its entries; these keys tell the two apart.
const PATH_KEYS = ['selectionKind', 'pathCode', 'groupType']
const ENTRY_KEYS = ['label', 'atMost', 'resolutionKind', 'rollValue', 'rollRange']

const keyName = (property) =>
  property.type !== 'Property' || property.computed
    ? undefined
    : property.key.type === 'Identifier'
      ? property.key.name
      : property.key.type === 'Literal' && typeof property.key.value === 'string'
        ? property.key.value
        : undefined

const unwrapped = (node) =>
  node?.type === 'TSAsExpression' ||
  node?.type === 'TSSatisfiesExpression' ||
  node?.type === 'TSNonNullExpression' ||
  node?.type === 'ParenthesizedExpression'
    ? unwrapped(node.expression)
    : node

const property = (object, name) => object.properties.find((entry) => keyName(entry) === name)

/** Returns the converted source and every use of the old shape the rules could not rewrite. */
export function convertEffectPathSource(source, filename) {
  const { program, errors } = parseSync(filename, source)
  if (errors.length > 0) throw new Error(`${filename}: ${errors[0].message}`)

  const edits = []
  const unresolved = []
  const line = (offset) => source.slice(0, offset).split('\n').length
  const report = (node, reason) => unresolved.push({ line: line(node.start), reason })
  const rename = (key, to) =>
    edits.push({ start: key.start, end: key.end, text: key.type === 'Literal' ? `'${to}'` : to })

  const convertBlock = (owner, entry) => {
    const block = unwrapped(entry.value)
    if (entry.shorthand || block.type !== 'ObjectExpression')
      return report(entry, '`resultBlock` is not an object literal')
    const isPath = PATH_KEYS.some((key) => property(owner, key))
    if (!isPath && !ENTRY_KEYS.some((key) => property(owner, key)))
      return report(entry, '`resultBlock` in an object that reads as neither a path nor an entry')
    rename(entry.key, isPath ? 'results' : 'resultBlocks')
    edits.push({ start: entry.value.start, end: entry.value.start, text: '[' })
    edits.push({ start: entry.value.end, end: entry.value.end, text: ']' })
    if (property(block, 'order')) return
    if (block.properties.some(({ type }) => type === 'SpreadElement')) return
    const id = property(block, 'id')
    edits.push(
      id
        ? { start: id.end, end: id.end, text: ', order: 1' }
        : { start: block.start + 1, end: block.start + 1, text: ' order: 1,' }
    )
  }

  const visitObject = (object) => {
    const selectionKind = unwrapped(property(object, 'selectionKind')?.value)
    const entryList = selectionKind?.type === 'Literal' && ENTRY_LISTS[selectionKind.value]
    for (const entry of object.properties) {
      const name = keyName(entry)
      if (name === 'resultBlock') convertBlock(object, entry)
      if ((name !== 'options' && name !== 'rows') || !property(object, 'pathCode')) continue
      if (name === entryList)
        edits.push(
          entry.shorthand
            ? { start: entry.start, end: entry.end, text: `results: ${name}` }
            : { start: entry.key.start, end: entry.key.end, text: 'results' }
        )
      else report(entry, `\`${name}\` on a path whose selection kind is not readable here`)
    }
  }

  const visit = (node) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach(visit)
    if (typeof node.type !== 'string') return
    if (node.type === 'ObjectExpression') visitObject(node)
    if (
      (node.type === 'MemberExpression' || node.type === 'TSPropertySignature') &&
      !node.computed &&
      (node.property ?? node.key)?.name === 'resultBlock'
    )
      report(node, 'reads or types `resultBlock`')
    if (node.type === 'Literal' && node.value === 'resultBlock')
      report(node, "names 'resultBlock' in a string")
    for (const [key, child] of Object.entries(node))
      if (key !== 'type' && key !== 'start' && key !== 'end') visit(child)
  }
  visit(program)

  let converted = source
  for (const edit of edits.sort((left, right) => right.start - left.start || right.end - left.end))
    converted = converted.slice(0, edit.start) + edit.text + converted.slice(edit.end)
  return { source: converted, unresolved }
}

function sourceFiles(target) {
  if (fs.statSync(target).isFile()) return [target]
  return fs
    .readdirSync(target, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => !/[\\/](node_modules|dist|_generated)[\\/]/.test(file))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes('--check')
  const targets = process.argv.slice(2).filter((argument) => argument !== '--check')
  let changed = 0
  let unresolvedCount = 0
  for (const file of targets.flatMap(sourceFiles)) {
    const source = fs.readFileSync(file, 'utf8')
    if (!source.includes('resultBlock') && !/\b(options|rows)\b/.test(source)) continue
    const result = convertEffectPathSource(source, file)
    for (const { line, reason } of result.unresolved) {
      unresolvedCount += 1
      console.log(`UNRESOLVED ${file}:${line} ${reason}`)
    }
    if (result.source === source) continue
    changed += 1
    if (check) console.log(`WOULD CHANGE ${file}`)
    else fs.writeFileSync(file, result.source)
  }
  console.log(`${check ? 'would change' : 'changed'} ${changed}; unresolved ${unresolvedCount}`)
  if (check && changed + unresolvedCount > 0) process.exit(1)
}
