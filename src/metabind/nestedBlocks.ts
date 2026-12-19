import { scanDeclarations, type Kind } from './scan'
import type { ReportEntry } from './report'
import { record } from './parse'

const kinds: Record<string, [Kind, string]> = {
  'meta-bind': ['meta-bind', 'field'], 'meta-bind-button': ['button block', 'button'],
  'meta-bind-js-view': ['JS view', 'JS view'], 'meta-bind-embed': ['embed', 'embed'],
}

export function yamlId(source: string, parseYaml: (source: string) => unknown): string | undefined {
  try {
    const raw = parseYaml(source)
    return record(raw) && typeof raw.id === 'string' && raw.id.trim() ? raw.id : undefined
  } catch { return undefined }
}

export function nestedBlocks(markdown: string, draft: boolean, parseYaml: (source: string) => unknown) {
  const entries: ReportEntry[] = []
  const ids = new Map<string, { fence: string; line: number }>()
  scanDeclarations(markdown, draft, ({ line, marker, info, body }) => {
    const fence = marker + info
    for (let i = 0; i < body.length; i++) {
      const match = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s]+)(?:\s.*)?$/.exec(body[i])
      const definition = match && kinds[match[2]]
      if (!definition) continue
      const start = i
      while (i + 1 < body.length && !/^ {0,3}(?:`{3,}|~{3,})[ \t]*$/.test(body[i + 1])) i++
      const source = body.slice(start + 1, i + 1).join('\n')
      if (match[2] === 'meta-bind-button') {
        const id = yamlId(source, parseYaml)
        if (id && !ids.has(id)) ids.set(id, { fence, line })
      }
      const effect = `Meta Bind shows this block as text, not a ${definition[1]}: it is inside the ${fence} fence opened at L${line}, so it was not checked. To make it work, write it without the outer fence; if it is an example, leave it.`
      const declaration = { line: line + start + 1, kind: definition[0], source: `(inside the ${fence} fence opened at L${line})`, inline: false, diagnostics: [] }
      entries.push({ declaration, diagnostics: [{ level: 'warning', effect }], facts: [], excludeFromFix: true })
    }
  })
  return { entries, ids }
}
