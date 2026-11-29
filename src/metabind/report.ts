import type { Diagnostic, ParsedDeclaration } from './parse'

const BUDGET = 10_000
export const CORRECTED_MARKDOWN = '<corrected Markdown>'
export type ReportEntry = { declaration: ParsedDeclaration; diagnostics: Diagnostic[]; facts: string[]; runsOnRender?: boolean }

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
      `  ${clip([`${level}: ${effect}`, cause, position].filter(Boolean).join(' · '), 300)}`),
    ...entry.facts.map((fact) => `  ${clip(fact, 900)}`),
  ]
}

export function exampleCall(path: string, fromLine?: number, text?: string): string {
  return `note_fields(${JSON.stringify({
    path, text, from_line: fromLine,
  })})`
}

export function report(path: string, entries: ReportEntry[], draft: boolean, excluded: boolean, fromLine: number): string {
  const totals = { ok: 0, warning: 0, error: 0 }
  for (const entry of entries) totals[status(entry)]++
  const scope = `${draft ? 'in the given text for ' : ''}${JSON.stringify(path)}`
  const exclusion = excluded ? ' Meta Bind does not render inline fields in this folder (excluded folders setting).' : ''
  const header = `${scope}: ${entries.length} Meta Bind declarations — ${totals.ok} ok, ${totals.warning} warnings, ${totals.error} errors.${exclusion}`
  const lines = [header]
  let used = header.length
  let shown = 0
  let reducedDetails = false
  // Reserve space for the final line, including the path and the continuation example.
  const continuationText = draft ? '<the same text>' : undefined
  const contentBudget = BUDGET - 300 - exampleCall(path, Number.MAX_SAFE_INTEGER, CORRECTED_MARKDOWN).length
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
      lines.push(`Showed ${shown} of ${entries.length} declarations. Line ${next} is too dense to resume with from_line. Check a smaller excerpt with ${exampleCall(path, undefined, CORRECTED_MARKDOWN)}.`)
    } else {
      lines.push(`Showed declarations on lines ${first}–${last} (${shown} of ${entries.length}). For the rest call note_fields with from_line=${next}. ${exampleCall(path, next, continuationText)}.`)
    }
  } else if (reducedDetails) {
    lines.push(`Check a smaller excerpt to see the omitted details with ${exampleCall(path, undefined, CORRECTED_MARKDOWN)}.`)
  } else if (totals.warning || totals.error) {
    lines.push(`Fix the lines marked warning or error and call note_fields again with the corrected text before writing it. ${exampleCall(path, undefined, CORRECTED_MARKDOWN)}`)
  } else if (draft && fromLine === 1) {
    lines.push(entries.some(({ runsOnRender }) => runsOnRender)
      ? 'The text is valid, but it contains a field that changes notes or runs JavaScript when shown (listed above). Tell the user before inserting it.'
      : "The text is valid for this note. Insert it with the host's file edit tool; it goes through approval.")
  } else if (draft) {
    lines.push(`Check all lines before inserting the draft with ${exampleCall(path, 1, CORRECTED_MARKDOWN)}.`)
  }
  return lines.join('\n')
}
