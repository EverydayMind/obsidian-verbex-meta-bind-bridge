export type Kind = 'INPUT' | 'VIEW' | 'BUTTON' | 'button block' | 'JS view' | 'embed' | 'meta-bind' | 'unknown'
export type Declaration = { line: number; kind: Kind; source: string; inline: boolean; problem?: string }

const FIELD_PREFIX = /\b(INPUT|VIEW|BUTTON)\[/
export const TRAILING_TEXT_PROBLEM = 'The declaration must end with ]; move any following text (such as %) outside the code.'
const INLINE_FIELD_START = /^(INPUT|VIEW|BUTTON)\[/i
const BARE = new RegExp(FIELD_PREFIX, 'g')
const BLOCKS: ReadonlyMap<string, Kind> = new Map([
  ['meta-bind', 'meta-bind'], ['meta-bind-button', 'button block'],
  ['meta-bind-js-view', 'JS view'], ['meta-bind-embed', 'embed'],
])

function field(source: string, line: number, inline: boolean): Declaration | undefined {
  const first = (inline ? INLINE_FIELD_START : FIELD_PREFIX).exec(source)
  const prefix = first?.index === 0 ? first[1] : undefined
  const match = !prefix && inline ? FIELD_PREFIX.exec(source) : undefined
  if (inline && match && match.index > 0) {
    return {
      line, source, kind: match[1].toUpperCase() as Kind, inline,
      problem: 'Meta Bind renders an inline field only when the whole code span is the declaration (it must start with INPUT[, VIEW[ or BUTTON[ and end with ]). Remove the other text from the backticks; for a block field use a fenced code block: ```meta-bind on its own line, the declaration, then ```.',
    }
  }
  if (!prefix) {
    if (!inline && !source) return undefined
    if (inline && !/^[A-Z][A-Z0-9_-]*\[/.test(source)) return undefined
    return { line, source, kind: inline ? 'unknown' : 'meta-bind', inline, problem: 'Use INPUT[, VIEW[, or BUTTON[ as the declaration prefix.' }
  }
  const kind = prefix.toUpperCase() as Kind
  const problem = prefix !== kind ? `Use the uppercase prefix ${kind}[.`
    : !source.endsWith(']') ? TRAILING_TEXT_PROBLEM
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
const QUOTE = /^ {0,3}>/
const LIST_ITEM = /^( {0,3})([-+*]|\d{1,9}[.)])(?=[ \t])/
const PROPERTY_LINE = /^(?![ \t]*(?:[-+*]|\d{1,9}[.)])[ \t])[ \t]*(?:"(?:\\.|[^"\\])+"|'(?:''|[^'])+'|[^\s:#[\]{}>|][^:]*):(?:[ \t]|$)/
const PROPERTY_CONTINUATION = /^(?:[ \t]|- |#|$)/

function indentation(line: string, start: number, stop = Infinity): { width: number; length: number } {
  let column = start
  let length = 0
  while (column < start + stop) {
    const char = line[length]
    if (char !== ' ' && char !== '\t') break
    column += char === ' ' ? 1 : 4 - column % 4
    length++
  }
  return { width: column - start, length }
}

function stripIndent(line: string, column: number, width: number): string {
  const indent = indentation(line, column, width)
  return ' '.repeat(Math.max(0, indent.width - width)) + line.slice(indent.length)
}

function expandIndent(line: string, column: number): string {
  const { width, length } = indentation(line, column)
  return ' '.repeat(width) + line.slice(length)
}

function stripQuote(line: string, limit = Infinity): { depth: number; content: string; column: number } {
  let depth = 0
  let column = 0
  while (depth < limit) {
    const prefix = QUOTE.exec(expandIndent(line, column))?.[0]
    if (!prefix) break
    line = stripIndent(line, column, prefix.length - 1).slice(1)
    column += prefix.length
    if (line.startsWith(' ') || line.startsWith('\t')) {
      line = stripIndent(line, column, 1)
      column++
    }
    depth++
  }
  return { depth, content: line, column }
}

export type FenceVisit = { line: number; marker: string; info: string; body: string[] }
export function scanDeclarations(markdown: string, draft = false, visitFence?: (fence: FenceVisit) => void): Declaration[] {
  const lines = markdown.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)
  const declarations: Declaration[] = []
  let index = 0
  if (/^---[ \t]*$/.test(lines[0])) {
    const end = lines.findIndex((line, number) => number > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(line))
    const properties = draft && end > 0 ? lines.slice(1, end) : []
    if (end >= 0 && (!draft || (lines[end].startsWith('---') && properties.some((line) => PROPERTY_LINE.test(line)) &&
      properties.every((line) => PROPERTY_LINE.test(line) || PROPERTY_CONTINUATION.test(line))))) {
      for (let number = 1; number < end; number++) {
        const source = lines[number]
        const match = FIELD_PREFIX.exec(source)
        if (!match) continue
        declarations.push({
          line: number + 1, source, kind: match[1].toUpperCase() as Kind, inline: false,
          problem: 'Meta Bind does not render fields inside frontmatter, and this text replaces the property value itself. Keep the property value (for example status: in progress) and put the field in the note body.',
        })
      }
      index = end + 1
    }
  }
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
    const leadingColumns = indentation(quoted.content, quoted.column).width
    if (quoted.content.trim()) {
      while ((listIndents.at(-1) ?? 0) > leadingColumns) {
        flush()
        listIndents.pop()
      }
    }
    let containerIndent = listIndents.at(-1) ?? 0
    let column = quoted.column + containerIndent
    let line = stripIndent(quoted.content, quoted.column, containerIndent)
    const item = LIST_ITEM.exec(expandIndent(line, column))
    if (item) {
      const [prefix, indent, marker] = item
      const afterMarker = stripIndent(line, column, indent.length).slice(marker.length)
      if (afterMarker.trim()) {
        flush()
        // CommonMark treats padding beyond four columns as one column plus indented content.
        const padding = indentation(afterMarker, column + prefix.length).width
        const width = padding > 4 ? 1 : padding
        containerIndent += prefix.length + width
        listIndents.push(containerIndent)
        line = stripIndent(afterMarker, column + prefix.length, width)
        column = quoted.column + containerIndent
      }
    }
    const opening = FENCE.exec(expandIndent(line, column))
    if (opening && (opening[2][0] === '~' || !opening[3].includes('`'))) {
      flush()
      const [, indent, marker, info] = opening
      const kind = BLOCKS.get(info.trim().split(/\s/, 1)[0])
      const openingLine = ++index
      const body: string[] = []
      const fenceBody: string[] = []
      while (index < lines.length) {
        const continuation = stripQuote(lines[index], quoteDepth)
        if (continuation.depth !== quoteDepth ||
          (continuation.content.trim() && indentation(continuation.content, continuation.column).width < containerIndent)) break
        const content = stripIndent(continuation.content, continuation.column, containerIndent)
        const contentColumn = continuation.column + containerIndent
        const next = FENCE.exec(expandIndent(content, contentColumn))
        if (next && next[2][0] === marker[0] && next[2].length >= marker.length && /^[ \t]*$/.test(next[3])) {
          index++
          break
        }
        if (kind) body.push(stripIndent(content, contentColumn, indent.length))
        if (visitFence && !kind) fenceBody.push(expandIndent(content, contentColumn))
        index++
      }
      if (!kind && visitFence) visitFence({ line: openingLine, marker, info: info.trim(), body: fenceBody })
      if (kind) {
        const source = body.join('\n').trim()
        if (kind !== 'meta-bind') {
          declarations.push({ line: openingLine, source, kind, inline: false })
        } else {
          const declaration = field(source, openingLine, false)
          if (declaration) {
            if ((source.match(/^[ \t]*(?:INPUT|VIEW|BUTTON)\[/gm)?.length ?? 0) > 1 ||
              /\]\s+(?:INPUT|VIEW|BUTTON)\[/.test(source)) {
              declaration.problem = 'A meta-bind block accepts one declaration; put each declaration in its own block.'
            }
            declarations.push(declaration)
          }
        }
      }
      continue
    }
    if (!line.trim() || (!paragraph.length && indentation(line, column).width >= 4)) {
      flush()
      index++
      continue
    }
    const heading = /^ {0,3}#{1,6}(?:\s|$)/.test(expandIndent(line, column))
    if (heading) flush()
    paragraph.push(line)
    index++
    if (heading) flush()
  }
  flush()
  return declarations
}
