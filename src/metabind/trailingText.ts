import { parseDeclaration, type MetaBindSettings, type ParsedDeclaration, type ParserPort } from './parse'
import { TRAILING_TEXT_PROBLEM, type Declaration } from './scan'

export function trailingCandidate(declaration: Declaration, path: string, parser: ParserPort, settings: MetaBindSettings): ParsedDeclaration | undefined {
  if (declaration.problem !== TRAILING_TEXT_PROBLEM) return undefined
  const positions: number[] = []
  for (let i = declaration.source.length - 1; i > declaration.kind.length && positions.length < 32; i--) {
    if (declaration.source[i] === ']') positions.push(i)
  }
  let fallback: ParsedDeclaration | undefined
  for (const i of positions) {
    try {
      const candidate = parseDeclaration({ ...declaration, source: declaration.source.slice(0, i + 1), problem: undefined }, path, parser, settings)
      if (!candidate.details) continue
      if (!candidate.diagnostics.some(({ level }) => level === 'error')) return candidate
      fallback ??= candidate
    } catch { /* Ignore candidates the parser cannot handle. */ }
  }
  return fallback
}

export function transferTrailingDiagnostics(diagnostics: ParsedDeclaration['diagnostics'], temporary: Set<string>, evidence: Set<string>, limit: number, addEvidence: (path: string) => void): ParsedDeclaration['diagnostics'] {
  if (!diagnostics.length || new Set([...evidence, ...temporary]).size > limit) return []
  for (const path of temporary) addEvidence(path)
  return diagnostics.map((diagnostic) => ({ ...diagnostic, effect: `Inside the declaration: ${diagnostic.effect}` }))
}
