import type { Diagnostic, ParsedDeclaration } from './parse'

const BUDGET = 10_000
export const CORRECTED_MARKDOWN = '<corrected Markdown>'
export const SAME_TEXT = '<the same text>'
// hints repeats the fix suggestions that are also the last facts, for readers that show them next to the problems.
export type ReportEntry = { declaration: ParsedDeclaration; diagnostics: Diagnostic[]; facts: string[]; hints?: string[]; runsOnRender?: boolean; excludeFromFix?: boolean }

function clip(text: string, max: number): string {
  const line = text.replace(/\r\n?|\n/g, '\\n')
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

function status(entry: ReportEntry): 'ok' | 'warning' | 'error' {
  if (entry.diagnostics.some(({ level }) => level === 'error')) return 'error'
  return entry.diagnostics.length ? 'warning' : 'ok'
}

function entryLines(entry: ReportEntry): string[] {
  const { line, kind, source } = entry.declaration
  return [
    `L${line} ${status(entry)} ${kind} ${clip(source, 120)}`.trimEnd(),
    ...entry.diagnostics.map(({ level, effect, cause, position }) =>
      `  ${clip([`${level}: ${effect}`, cause, position].filter(Boolean).join(' · '), 900)}`),
    ...entry.facts.map((fact) => `  ${clip(fact, 900)}`),
  ]
}

export function exampleCall(path: string, fromLine?: number, text?: string): string {
  return `note_fields(${JSON.stringify({
    path, text, from_line: fromLine,
  })})`
}

function problemLineList(lines: number[], limit: number): string {
  const exact = lines.join(', ')
  if (exact.length <= limit) return exact
  const ranges: string[] = []
  let used = 0
  for (let start = 0; start < lines.length;) {
    let end = start
    while (lines[end + 1] === lines[end] + 1) end++
    const range = start === end ? String(lines[start]) : `${lines[start]}–${lines[end]}`
    used += range.length + 2
    if (used > limit - 24) return `${ranges.join(', ')}, and ${lines.length - start} more`
    ranges.push(range)
    start = end + 1
  }
  return ranges.join(', ')
}

export function report(path: string, allEntries: ReportEntry[], draft: boolean, excluded: boolean, fromLine: number, scanned = allEntries.length, emptyText = false): string {
  const totals = { ok: 0, warning: 0, error: 0 }
  const problems = new Set<number>()
  for (const entry of allEntries) {
    const level = status(entry)
    totals[level]++
    if (draft && level !== 'ok' && !entry.excludeFromFix) problems.add(entry.declaration.line)
  }
  const entries = allEntries.filter(({ declaration }) => declaration.line >= fromLine)
  const scope = `${draft ? 'in the given text for ' : ''}${JSON.stringify(path)}`
  const exclusion = excluded ? ' Meta Bind does not show inline fields, inline buttons or meta-bind blocks in this folder (excluded folders setting), including those inside embeds; button blocks, JS views and embeds still render.' : ''
  const countScope = draft ? ' (whole text)' : ''
  const header = `${scope}: ${allEntries.length} Meta Bind declarations${countScope} — ${totals.ok} ok, ${totals.warning} warnings, ${totals.error} errors.${exclusion}`
  const corrected = exampleCall(path, undefined, CORRECTED_MARKDOWN)
  // Keep room for declaration rows and the correction message within the result budget.
  const lineListBudget = BUDGET - header.length - corrected.length - 1_500
  const problemLines = draft && problems.size ? ` (lines ${problemLineList([...problems], lineListBudget)})` : ''
  const fix = `Fix the lines marked warning or error${problemLines} and call note_fields again with the corrected text before writing it. ${corrected}`
  const omitted = `Check a smaller excerpt to see the omitted details with ${corrected}.`
  const lines = [header]
  let used = header.length
  let shown = 0
  let reducedDetails = false
  // Reserve space for the final line, including the path and the continuation example.
  const continuationText = draft ? SAME_TEXT : undefined
  const continuationBudget = 230 + exampleCall(path, Number.MAX_SAFE_INTEGER, CORRECTED_MARKDOWN).length
  const finalBudget = totals.warning || totals.error ? fix.length : 165
  const contentBudget = BUDGET - (draft ? 72 : 200) - Math.max(continuationBudget, finalBudget)
  while (shown < entries.length) {
    const line = entries[shown].declaration.line
    let next = shown
    const group: string[][] = []
    // from_line can only resume at a line boundary. Keep same-line declarations together.
    while (next < entries.length && entries[next].declaration.line === line) {
      group.push(entryLines(entries[next]))
      next++
    }
    const full = group.flat().join('\n')
    if (used + 1 + full.length <= contentBudget) {
      lines.push(full)
      used += 1 + full.length
      shown = next
      continue
    }
    if (shown > 0) break
    // If one line alone exceeds a page, it cannot be split by from_line.
    reducedDetails = true
    const headings = group.map(([heading]) => heading)
    const summary = headings.join('\n')
    if (used + summary.length + 1 > contentBudget) {
      for (const heading of headings) {
        if (used + heading.length + 1 > contentBudget) break
        lines.push(heading)
        used += heading.length + 1
        shown++
      }
      break
    }
    lines.push(summary, '  Details omitted for this line because it exceeds the result budget.')
    used += summary.length + 70
    shown = next
  }

  if (shown < entries.length) {
    const first = entries[0].declaration.line
    const last = entries[shown - 1]?.declaration.line ?? first
    const next = entries[shown].declaration.line
    if (next === last) {
      lines.push(`Showed ${shown} of ${entries.length} declarations. Line ${next} is too dense to resume with from_line. Check a smaller excerpt with ${corrected}.`)
    } else {
      lines.push(`Showed declarations on lines ${first}–${last} (${shown} of ${entries.length}). For the rest call note_fields with from_line=${next}. ${exampleCall(path, next, continuationText)}.`)
    }
  } else {
    if (reducedDetails && !draft) {
      lines.push(omitted)
    } else if (totals.warning || totals.error) {
      lines.push(draft ? fix : 'The displayed declarations include warnings or errors.')
    } else if (draft) {
      lines.push(allEntries.some(({ runsOnRender }) => runsOnRender)
        ? 'The text is valid, but it contains a field that changes notes or runs JavaScript when shown. Tell the user before inserting it.'
        : emptyText ? 'The text is valid for this note.' : "The text is valid for this note. Insert it with the host's file edit tool; it goes through approval.")
    }
  }
  if (!draft && (fromLine > 1 || shown < entries.length)) {
    const displayed = shown ? `displayed declaration lines ${entries[0].declaration.line}–${entries[shown - 1].declaration.line}` : 'no declarations displayed'
    lines[0] += ` Scanned the whole note: ${scanned} declarations; ${displayed} (from_line=${fromLine}).`
  }
  return lines.join('\n')
}
