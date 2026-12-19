import { ANSWER_CHECK_LIMITS, type AnswerCheckCode, type AnswerCheckResult } from '../../contracts/agentinterop/answer-check-v1/protocol'
import { resolveMetaBind } from '../provider/capabilities'
import type { MetaBindStatus } from '../provider/hostSupport'
import { parseDeclaration, type Diagnostic } from './parse'
import { scanDeclarations, type Declaration } from './scan'

const empty = (): AnswerCheckResult => ({ version: 1, checked: 0, problems: [] })
const identifier = /^[A-Za-z][A-Za-z0-9]*$/

// Find separators outside arguments, property subscripts, and quoted strings.
function separators(source: string, needle: string): number[] {
  const positions: number[] = []
  let square = 0, paren = 0, quote = '', escaped = false
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quote) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === quote) quote = ''
    } else if (char === '\\') i++
    else if ((paren > 0 || square > 0) && (char === "'" || char === '"')) quote = char
    else if (char === '[') square++
    else if (char === ']') square--
    else if (char === '(') paren++
    else if (char === ')') paren--
    else if (char === needle && square === 0 && paren === 0) positions.push(i)
  }
  return positions
}

function localTarget(target: string): string {
  const hash = separators(target, '#')[0]
  if (hash === undefined) return target
  const note = target.slice(0, hash)
  if (/[\^|:<>"?*\\]/.test(note) || [...note].some((char) => char.charCodeAt(0) < 32)) return target
  return target.slice(hash + 1)
}

function viewBoundary(source: string): number | undefined {
  let depth = 1, paren = 0, quote = ''
  for (let i = 5; i < source.length; i++) {
    const char = source[i]
    if (char === '\\') { i++; continue }
    if (quote) { if (char === quote) quote = ''; continue }
    if ((paren > 0 || depth > 1) && (char === "'" || char === '"')) { quote = char; continue }
    if (char === '(') paren++
    else if (char === ')') paren--
    else if (char === '[') depth++
    else if (char === ']' && --depth === 0) return i
  }
  return undefined
}

export function normalize(declaration: Declaration): Declaration {
  let { source } = declaration
  if (declaration.kind === 'INPUT' && source.endsWith(']')) {
    const body = source.slice(6, -1)
    const colon = separators(body, ':')[0]
    if (colon !== undefined) source = `INPUT[${body.slice(0, colon + 1)}${localTarget(body.slice(colon + 1))}]`
  } else if (declaration.kind === 'VIEW') {
    const boundary = viewBoundary(source)
    if (boundary !== undefined) {
      const expression = source.slice(0, boundary + 1).replace(/\\[\s\S]|\{((?:\\[\s\S]|[^{}\\])*)\}/g,
        (match, target: string | undefined) => target === undefined ? match : `{${localTarget(target)}}`)
      source = expression + source.slice(boundary + 1)
    }
    const end = viewBoundary(source)
    const suffix = end === undefined ? undefined : /^\s*\[/.exec(source.slice(end + 1))
    if (end !== undefined && suffix && source.endsWith(']')) {
      const start = end + 1 + suffix[0].length
      const body = source.slice(start, -1)
      const colon = separators(body, ':')[0]
      if (colon !== undefined) source = `${source.slice(0, start)}${body.slice(0, colon + 1)}${localTarget(body.slice(colon + 1))}]`
    }
  }
  return { ...declaration, source }
}

function placeholder(declaration: Declaration): boolean {
  const { source, kind } = declaration
  if (source.includes('...') || source.includes('…')) return true
  if (kind === 'INPUT') {
    const name = /^INPUT\[\s*([^(:\]]+)/.exec(source)?.[1]?.trim()
    return name !== undefined && !identifier.test(name)
  }
  if (kind === 'VIEW') {
    const match = /^VIEW\[([^\]]*)\](?:\s*\[([^(:\]]*))?/.exec(source)
    if (match && match[2] === undefined && !match[1].includes('{') && /^\p{L}+$/u.test(match[1]) && !/^[A-Za-z]+$/.test(match[1])) return true
    const name = match?.[2]?.trim()
    return name !== undefined && name !== '' && !identifier.test(name)
  }
  return false
}

// A sample often nests a meta-bind fence with the same backtick count, so the sample
// ends while the inner fence is still open. Pasted, that block runs to the end, so
// close it at the end of the sample (appending keeps every line number).
function closeOpenFence(sample: string[]): string[] {
  let marker: string | undefined
  for (const line of sample) {
    if (marker) {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)
      if (close && close[1][0] === marker[0] && close[1].length >= marker.length) marker = undefined
      continue
    }
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (open && !(open[1][0] === '`' && open[2].includes('`'))) marker = open[1]
  }
  return marker ? [...sample, marker] : sample
}

function declarations(text: string): Declaration[] {
  const found = scanDeclarations(text)
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i])
    if (!open || (open[1][0] === '`' && open[2].includes('`'))) continue
    const start = i + 1
    const marker = open[1]
    while (++i < lines.length) {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines[i])
      if (close && close[1][0] === marker[0] && close[1].length >= marker.length) break
    }
    // Samples to paste: text, markdown, md, or a fence without a language.
    if (!/^\s*(?:text|markdown|md)?\s*$/.test(open[2])) continue
    found.push(...scanDeclarations(closeOpenFence(lines.slice(start, i)).join('\n')).map((item) => ({
      ...item, line: item.line + start,
      problem: item.problem?.startsWith('Wrap the entire declaration') ? 'answer-check:not-wrapped' : item.problem,
    })))
  }
  return found.map((item) => {
    const source = item.source.trim()
    if (!item.inline || !/^`(?:INPUT|VIEW|BUTTON)\[/.test(source) || !source.endsWith('`')) return item
    const inner = scanDeclarations('`' + source.slice(1, -1) + '`')[0]
    return inner ? { ...inner, line: item.line } : item
  }).filter((item) => !item.problem?.startsWith('Wrap the entire declaration') &&
    !item.problem?.startsWith('Meta Bind does not render fields inside frontmatter'))
    .sort((a, b) => a.line - b.line)
}

function codeFor(diagnostic: Diagnostic, kind: Declaration['kind']): AnswerCheckCode | undefined {
  const message = `${diagnostic.effect} ${diagnostic.cause ?? ''}`
  if (/must end with \]/i.test(message)) return 'not_closed'
  if (/is block-only/i.test(message)) return 'block_only_inline'
  if (/Expected (?:a view field type|an input field type|an input field type or template name)/i.test(message)) return 'unknown_type'
  if (kind === 'button block' && diagnostic.level === 'error') return 'block_invalid'
  if (diagnostic.level === 'warning') return 'invalid_argument'
  return 'parse_error'
}

export function checkAnswer(request: unknown, status: () => MetaBindStatus, anyNotePath: () => string | undefined): AnswerCheckResult {
  const output = empty()
  try {
    const text = (request as { text?: unknown } | null)?.text
    if (typeof text !== 'string' || text.length > ANSWER_CHECK_LIMITS.maxTextChars) return output
    const resolved = resolveMetaBind(status(), 'note_fields')
    if (!resolved.ok) return output
    const path = anyNotePath()
    if (!path) return output
    for (const declaration of declarations(text.replace(/\r(?!\n)/g, ' '))) {
      if (placeholder(declaration)) continue
      output.checked++
      let code: AnswerCheckCode | undefined
      try {
        if (declaration.problem === 'answer-check:not-wrapped') code = 'not_wrapped'
        else if (declaration.kind === 'BUTTON' && !declaration.problem) {
          const match = /^BUTTON\[([^[\]^]*)\]$/.exec(declaration.source)
          if (!match || match[1].split(',').some((id) => !id.trim())) code = 'parse_error'
        } else {
          const parsed = parseDeclaration(normalize(declaration), path, resolved.parser, resolved.settings)
          code = parsed.diagnostics.map((item) => codeFor(item, declaration.kind)).find((item) => item !== undefined)
          if (!code && parsed.details?.kind === 'input' && parsed.details.hints.length) code = 'invalid_argument'
        }
      } catch {
        code = declaration.kind === 'button block' ? 'block_invalid' : 'parse_error'
      }
      if (code && output.problems.length < ANSWER_CHECK_LIMITS.maxProblems) output.problems.push({ line: declaration.line, code })
    }
  } catch {
    return output
  }
  return output
}
