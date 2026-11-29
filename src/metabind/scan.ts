export type Kind = 'INPUT' | 'VIEW' | 'BUTTON' | 'button block' | 'JS view' | 'embed' | 'meta-bind' | 'unknown'
export type Declaration = { line: number; kind: Kind; source: string; inline: boolean; problem?: string }

const PREFIX = /^(INPUT|VIEW|BUTTON)\[/i
const BARE = /\b(?:INPUT|VIEW|BUTTON)\[/gi
const BLOCKS: ReadonlyMap<string, Kind> = new Map([
  ['meta-bind', 'meta-bind'], ['meta-bind-button', 'button block'],
  ['meta-bind-js-view', 'JS view'], ['meta-bind-embed', 'embed'],
])

function field(source: string, line: number, inline: boolean): Declaration | undefined {
  const prefix = PREFIX.exec(source)?.[1]
  if (!prefix) {
    if (!inline && !source) return undefined
    if (inline && !/^[A-Z][A-Z0-9_-]*\[/.test(source)) return undefined
    return { line, source, kind: inline ? 'unknown' : 'meta-bind', inline, problem: 'Use INPUT[, VIEW[, or BUTTON[ as the declaration prefix.' }
  }
  const kind = prefix.toUpperCase() as Kind
  const problem = prefix !== kind ? `Use the uppercase prefix ${kind}[.`
    : !source.endsWith(']') ? 'The declaration must end with ]; move any following text (such as %) outside the code.'
    : undefined
  return { line, source, kind, inline, problem }
}

function escaped(text: string, start: number): boolean {
  let cursor = start
  while (cursor > 0 && text[cursor - 1] === '\\') cursor--
  return (start - cursor) % 2 === 1
}

function scanInline(lines: string[], firstLine: number, declarations: Declaration[]): void {
  const text = lines.join('\n')
  const breaks = [...text.matchAll(/\n/g)].map((match) => match.index)
  let lineOffset = 0
  const lineAt = (offset: number) => {
    while (breaks[lineOffset] < offset) lineOffset++
    return firstLine + lineOffset
  }
  const runs = [...text.matchAll(/`+/g)]
  const nextRun = new Map<number, number>()
  const closers = runs.map(() => -1)
  for (let index = runs.length - 1; index >= 0; index--) {
    const { 0: run, index: start } = runs[index]
    const width = run.length - Number(escaped(text, start))
    closers[index] = nextRun.get(width) ?? -1
    nextRun.set(run.length, index)
  }

  const bare = (start: number, end: number) => {
    let lineEnd = -1
    for (const match of text.slice(start, end).matchAll(BARE)) {
      const offset = start + match.index
      if (lineEnd < offset) {
        const nextBreak = text.indexOf('\n', offset)
        lineEnd = nextBreak < 0 ? end : nextBreak
      }
      declarations.push({
        line: lineAt(offset), kind: match[0].slice(0, -1).toUpperCase() as Kind, inline: true,
        source: text.slice(offset, Math.min(offset + 120, end, lineEnd)),
        problem: 'Wrap the entire declaration in backticks so Meta Bind renders it.',
      })
    }
  }

  let cursor = 0
  for (let index = 0; index < runs.length; index++) {
    const closingIndex = closers[index]
    if (closingIndex < 0) continue
    const opener = runs[index]
    const closer = runs[closingIndex]
    bare(cursor, opener.index)
    let source = text.slice(opener.index + opener[0].length, closer.index).replace(/\n/g, ' ')
    if (source.startsWith(' ') && source.endsWith(' ') && /[^ ]/.test(source)) source = source.slice(1, -1)
    const declaration = field(source, lineAt(opener.index), true)
    if (declaration) declarations.push(declaration)
    cursor = closer.index + closer[0].length
    index = closingIndex
  }
  bare(cursor, text.length)
}

const FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/
const QUOTE = /^ {0,3}>[ \t]?/
const LIST_ITEM = /^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]{1,4}(?=\S)/

function stripQuote(line: string, limit = Infinity): { depth: number; content: string } {
  let depth = 0
  while (depth < limit) {
    const prefix = QUOTE.exec(line)?.[0]
    if (!prefix) break
    line = line.slice(prefix.length)
    depth++
  }
  return { depth, content: line }
}

export function scanDeclarations(markdown: string): Declaration[] {
  const lines = markdown.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)
  let index = 0
  if (/^---[ \t]*$/.test(lines[0])) {
    const end = lines.findIndex((line, number) => number > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(line))
    if (end >= 0) index = end + 1
  }
  const declarations: Declaration[] = []
  let paragraph: string[] = []
  let quoteDepth = 0
  const listIndents: number[] = []
  const flush = () => {
    scanInline(paragraph, index - paragraph.length + 1, declarations)
    paragraph = []
  }

  while (index < lines.length) {
    const quoted = stripQuote(lines[index])
    if (quoted.depth !== quoteDepth) {
      flush()
      quoteDepth = quoted.depth
      listIndents.length = 0
    }
    const leadingSpaces = quoted.content.match(/^ */)![0].length
    if (quoted.content.trim()) {
      while ((listIndents.at(-1) ?? 0) > leadingSpaces) {
        flush()
        listIndents.pop()
      }
    }
    let containerIndent = listIndents.at(-1) ?? 0
    let line = quoted.content.slice(containerIndent)
    const item = LIST_ITEM.exec(line)
    if (item) {
      flush()
      containerIndent += item[0].length
      listIndents.push(containerIndent)
      line = line.slice(item[0].length)
    }
    const opening = FENCE.exec(line)
    if (opening && (opening[2][0] === '~' || !opening[3].includes('`'))) {
      flush()
      const [, indent, marker, info] = opening
      const kind = BLOCKS.get(info.trim().split(/\s/, 1)[0])
      const openingLine = ++index
      const body: string[] = []
      const removeIndent = new RegExp(`^ {0,${indent.length}}`)
      while (index < lines.length) {
        const continuation = stripQuote(lines[index], quoteDepth)
        if (continuation.depth !== quoteDepth ||
          (continuation.content.trim() && continuation.content.match(/^ */)![0].length < containerIndent)) break
        const content = continuation.content.slice(containerIndent)
        const next = FENCE.exec(content)
        if (next && next[2][0] === marker[0] && next[2].length >= marker.length && /^[ \t]*$/.test(next[3])) {
          index++
          break
        }
        if (kind) body.push(content.replace(removeIndent, ''))
        index++
      }
      if (kind) {
        const source = body.join('\n').trim()
        if (kind !== 'meta-bind') {
          declarations.push({ line: openingLine, source, kind, inline: false })
        } else {
          const declaration = field(source, openingLine, false)
          if (declaration) {
            if ((source.match(/^[ \t]*(?:INPUT|VIEW|BUTTON)\[/gim)?.length ?? 0) > 1 ||
              /\]\s+(?:INPUT|VIEW|BUTTON)\[/.test(source)) {
              declaration.problem = 'A meta-bind block accepts one declaration; put each declaration in its own block.'
            }
            declarations.push(declaration)
          }
        }
      }
      continue
    }
    if (!line.trim() || (!paragraph.length && /^(?: {4}|\t)/.test(line))) {
      flush()
      index++
      continue
    }
    const heading = /^ {0,3}#{1,6}(?:\s|$)/.test(line)
    if (heading) flush()
    paragraph.push(line)
    index++
    if (heading) flush()
  }
  flush()
  return declarations
}
