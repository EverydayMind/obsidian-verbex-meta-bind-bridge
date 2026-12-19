// Meta Bind 1.5.x FieldConfigs.ts, excluding its invalid sentinel.
export const INPUT_TYPES = [
  'toggle', 'slider', 'text', 'textArea', 'select', 'multiSelect', 'date', 'time', 'datePicker',
  'number', 'suggester', 'editor', 'imageSuggester', 'progressBar', 'inlineSelect', 'list',
  'listSuggester', 'inlineListSuggester', 'inlineList', 'imageListSuggester', 'dateTime',
]
const INLINE_TYPES = new Map([
  ['select', 'inlineSelect'], ['list', 'inlineList'], ['listSuggester', 'inlineListSuggester'],
])
const OPTIONS = new Set([
  'select', 'inlineSelect', 'multiSelect', 'suggester', 'listSuggester', 'inlineListSuggester',
  'imageSuggester', 'imageListSuggester',
])
const RANGE_ARGS = new Map([['min', 'minValue'], ['max', 'maxValue'], ['step', 'stepSize']])

function editDistance(left: string, right: string): number {
  if (Math.abs(left.length - right.length) > 2) return Infinity
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let row = 1; row <= left.length; row++) {
    const current = [row]
    for (let col = 1; col <= right.length; col++) {
      current[col] = Math.min(current[col - 1] + 1, previous[col] + 1, previous[col - 1] + Number(left[row - 1] !== right[col - 1]))
    }
    previous = current
  }
  return previous[right.length]
}

export function closestName(name: string, candidates: string[]): string | undefined {
  let best: string | undefined
  let distance = 3
  for (const candidate of [...candidates].sort()) {
    const next = editDistance(name, candidate)
    if (next < distance) {
      best = candidate
      distance = next
    }
  }
  return best
}

export function inputHints(source: string, type: string, args: { name: string }[], hasWarning: boolean, blockOnlyInline: boolean): string[] {
  const hints: string[] = []
  const invalid = type === 'invalid'
  const name = invalid ? /^INPUT\[\s*([\p{L}_$][\p{L}\p{N}_$-]*)/u.exec(source)?.[1] : type
  if (invalid && name && !INPUT_TYPES.includes(name)) {
    const candidate = closestName(name, INPUT_TYPES)
    if (candidate) hints.push(`Did you mean ${candidate}?`)
  }
  const accepted = new Set(args.map(({ name }) => name))
  const rangeHint = 'Use minValue(…), maxValue(…), stepSize(…)'
  if (invalid && (name === 'slider' || name === 'progressBar')) {
    hints.push(rangeHint)
  } else if (hasWarning && (name === 'slider' || name === 'progressBar')) {
    // Read argument names at the start of the declaration's argument list or after a comma.
    // Skip values, including quoted strings that can contain commas and parentheses.
    const list = /^INPUT\[\s*[\w$-]+\s*\(/.exec(source)?.[0]
    if (list) {
      const names = source.slice(list.length).matchAll(/'(?:\\[\s\S]|[^'\\])*'|([\w$-]+)\s*\((?:'(?:\\[\s\S]|[^'\\])*'|[^'()])*\)|\)/g)
      for (const [token, name] of names) {
        if (token === ')') break
        const replacement = RANGE_ARGS.get(name)
        if (replacement && !accepted.has(replacement)) {
          hints.push(rangeHint)
          break
        }
      }
    }
  }
  if ((hasWarning || invalid) && name && OPTIONS.has(name) && !accepted.has('option')) {
    hints.push('Write each choice as option(value), for example inlineSelect(option(todo), option(done))')
  }
  const inline = blockOnlyInline && INLINE_TYPES.get(type)
  if (inline) hints.push(`or use ${inline} inline`)
  return hints
}

export function ignoredButtonKeyHint(actionType: string | undefined, key: string, templaterAvailable?: boolean): string | undefined {
  if (actionType === 'createNote' && ['template', 'templateFile', 'templatePath'].includes(key)) {
    return `createNote cannot use a template; use templaterCreateNote with templateFile (needs the Templater plugin)${templaterAvailable ? '' : ' (Templater is not loaded in this vault)'}`
  }
}
