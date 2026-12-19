import type { Declaration } from './scan'
import { inputHints } from './hints'

export type RecordValue = Record<string, unknown>
export function record(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export type MetaBindSettings = {
  enableJs?: boolean
  ignoreCodeBlockRestrictions?: boolean
  viewFieldDisplayNullAsEmpty?: boolean
  excludedFolders?: string[]
  buttonTemplates?: unknown[]
}

export type ParserPort = {
  parseBindTarget(source: string, path: string): unknown
  input(source: string, path: string): unknown
  viewSyntax(source: string): unknown
  view(source: string, path: string): unknown
  jsView(source: string, path: string): unknown
  button(source: string): unknown
  buttonGroup(source: string): unknown
}

export class DeclarationShapeError extends Error {}
export function requireShape(condition: unknown): asserts condition {
  if (!condition) throw new DeclarationShapeError('Unexpected Meta Bind declaration shape')
}

type PropertyAccess = { type: 'object' | 'array'; prop: string; index: number }
export type BindTarget = {
  storageType: string
  storagePath: string
  storageProp: { path: PropertyAccess[] }
}

export function bindTarget(value: unknown): BindTarget {
  requireShape(record(value) && typeof value.storagePath === 'string' &&
    ['frontmatter', 'memory', 'globalMemory', 'scope'].includes(value.storageType as string) &&
    record(value.storageProp) && Array.isArray(value.storageProp.path) && value.storageProp.path.length > 0 &&
    value.storageProp.path.every((part: unknown) => record(part) &&
      (part.type === 'object' || part.type === 'array') && typeof part.prop === 'string' &&
      typeof part.index === 'number' && Number.isInteger(part.index)))
  return value as BindTarget
}

const optionalTarget = (value: unknown): BindTarget | undefined => value === undefined ? undefined : bindTarget(value)

export type Diagnostic = { level: 'warning' | 'error'; effect: string; cause?: string; position?: string }
const errorMessage = (error: unknown): string | undefined =>
  record(error) && typeof error.message === 'string' ? error.message : undefined
const errorText = (error: unknown): string | undefined => {
  if (typeof error === 'string') return error
  if (typeof error === 'number' || typeof error === 'boolean' || typeof error === 'bigint' || typeof error === 'symbol') {
    return String(error)
  }
  return errorMessage(error)
}

export function thrownDiagnostic(error: unknown, fallback: string): Diagnostic {
  return {
    level: 'error',
    effect: record(error) && typeof error.effect === 'string' ? error.effect : fallback,
    cause: (record(error) ? errorText(error.cause) : undefined) ?? errorText(error),
    position: record(error) && typeof error.positionContext === 'string' ? error.positionContext : undefined,
  }
}

function parserDiagnostic(value: unknown): Diagnostic {
  requireShape(record(value) && typeof value.effect === 'string' &&
    (value.errorLevel === 'WARNING' || value.errorLevel === 'ERROR' || value.errorLevel === 'CRITICAL') &&
    (value.positionContext === undefined || typeof value.positionContext === 'string'))
  const cause = typeof value.cause === 'string' ? value.cause : errorMessage(value.cause)
  requireShape(cause !== undefined)
  return { level: value.errorLevel === 'WARNING' ? 'warning' : 'error', effect: value.effect, cause, position: value.positionContext }
}

function result(value: unknown): { data: RecordValue; diagnostics: Diagnostic[] } {
  requireShape(record(value) && record(value.errorCollection) && Array.isArray(value.errorCollection.errors))
  const diagnostics = value.errorCollection.errors.map(parserDiagnostic)
  if (value.errorCollection.otherError !== undefined) {
    const cause = errorMessage(value.errorCollection.otherError)
    requireShape(cause !== undefined)
    diagnostics.push({ level: 'error', effect: 'Meta Bind could not parse this declaration.', cause })
  }
  return { data: value, diagnostics }
}

type FieldArgument = { name: string; value: unknown }
function fieldArguments(container: unknown): FieldArgument[] {
  requireShape(record(container) && Array.isArray(container.arguments))
  return container.arguments.map((argument: unknown) => {
    requireShape(record(argument) && typeof argument.getConfig === 'function')
    // The parser returns typed argument objects. Their read-only config identifies the validated value.
    const config: unknown = (argument.getConfig as () => unknown).call(argument)
    requireShape(record(config) && typeof config.type === 'string')
    return { name: config.type, value: argument.value }
  })
}

export type ButtonConfig = RecordValue & { label: string; style: string; id?: string; hidden?: boolean }
export function buttonConfig(value: unknown): ButtonConfig {
  requireShape(record(value) && typeof value.label === 'string' && typeof value.style === 'string' &&
    (value.hidden === undefined || typeof value.hidden === 'boolean') &&
    (value.id === undefined || typeof value.id === 'string') &&
    ((record(value.action) && value.actions === undefined) || (value.action === undefined && Array.isArray(value.actions))))
  return value as ButtonConfig
}

type Details =
  | { kind: 'input'; type: string; target?: BindTarget; args: FieldArgument[]; hints: string[] }
  | { kind: 'view'; type: string; template: (string | BindTarget)[]; writeTo?: BindTarget; markdown: boolean }
  | { kind: 'js'; targets: { name: string; target: BindTarget }[]; writeTo?: BindTarget }
  | { kind: 'button'; config: ButtonConfig }
  | { kind: 'group'; ids: string[] }
  | { kind: 'embed' }
export type ParsedDeclaration = Declaration & { diagnostics: Diagnostic[]; details?: Details }

export const BLOCK_ONLY = new Set(['select', 'multiSelect', 'editor', 'progressBar', 'list', 'listSuggester', 'imageListSuggester'])
export function range(args: FieldArgument[]): [number, number, number] {
  const get = (name: string, fallback: number): number => {
    const arg = args.find((entry) => entry.name === name)
    if (!arg) return fallback
    requireShape(typeof arg.value === 'number' && Number.isFinite(arg.value))
    return arg.value
  }
  return [get('minValue', 0), get('maxValue', 100), get('stepSize', 1)]
}

function parseInput(declaration: Declaration, path: string, parser: ParserPort, settings: MetaBindSettings) {
  const parsed = result(parser.input(declaration.source, path))
  const { data, diagnostics } = parsed
  requireShape(typeof data.inputFieldType === 'string')
  const args = fieldArguments(data.argumentContainer)
  const type = data.inputFieldType
  const blockOnlyInline = declaration.inline && !settings.ignoreCodeBlockRestrictions && BLOCK_ONLY.has(type)
  const hints = inputHints(declaration.source, type, args, diagnostics.some(({ level }) => level === 'warning'), blockOnlyInline)
  if (blockOnlyInline) {
    diagnostics.push({ level: 'error', effect: `${type} is block-only. Put it in a meta-bind code block.` })
  }
  if (type === 'slider' || type === 'progressBar') {
    const [min, max] = range(args)
    if (min >= max) diagnostics.push({ level: 'error', effect: 'minValue must be less than maxValue.' })
  }
  const details: Details = { kind: 'input', type, target: optionalTarget(data.bindTarget), args, hints }
  return { diagnostics, details }
}

function withoutWriteTarget(source: string): string | undefined {
  // Skip the template (including escaped text and quoted keys inside references).
  const prefix = /^VIEW\[(?:\\[\s\S]|\{(?:"(?:\\[\s\S]|[^"\\])*"|[^"}])*\}|[^\\{}\]])*\]\s*\[/.exec(source)?.[0]
  if (!prefix) return undefined
  let depth = 0
  for (const token of source.slice(prefix.length).matchAll(/'(?:\\[\s\S]|[^'\\])*'|[():]/g)) {
    if (token[0] === '(') depth++
    else if (token[0] === ')') depth--
    else if (token[0] === ':' && depth === 0) return source.slice(0, prefix.length + token.index).trimEnd() + ']'
  }
  return undefined
}

function parseView(source: string, path: string, parser: ParserPort): Pick<ParsedDeclaration, 'diagnostics' | 'details'> {
  const syntax = result(parser.viewSyntax(source))
  requireShape(Array.isArray(syntax.data.arguments) &&
    (syntax.data.templateDeclaration === undefined || Array.isArray(syntax.data.templateDeclaration)) &&
    (syntax.data.viewFieldType === undefined ||
      (record(syntax.data.viewFieldType) && typeof syntax.data.viewFieldType.value === 'string')))
  if (syntax.diagnostics.some(({ level }) => level === 'error')) return syntax
  const exceptions: Diagnostic[] = []
  let validated: unknown
  try {
    validated = parser.view(source, path)
  } catch (error) {
    // 1.5.x lets write-target validation errors escape from fromStringAndValidate.
    exceptions.push(thrownDiagnostic(error, 'Meta Bind could not validate this VIEW.'))
    const retry = syntax.data.writeToBindTarget === undefined ? undefined : withoutWriteTarget(source)
    if (!retry) return { diagnostics: [...syntax.diagnostics, ...exceptions] }
    try {
      validated = parser.view(retry, path)
    } catch (retryError) {
      return { diagnostics: [...syntax.diagnostics, ...exceptions, thrownDiagnostic(retryError, 'Meta Bind could not validate the VIEW without its write target.')] }
    }
  }
  const { data, diagnostics } = result(validated)
  requireShape(typeof data.viewFieldType === 'string' && Array.isArray(data.templateDeclaration))
  const args = fieldArguments(data.argumentContainer)
  return {
    diagnostics: [...exceptions, ...diagnostics],
    details: {
      kind: 'view', type: data.viewFieldType,
      template: data.templateDeclaration.map((part: unknown) => typeof part === 'string' ? part : bindTarget(part)),
      writeTo: optionalTarget(data.writeToBindTarget), markdown: args.find((arg) => arg.name === 'renderMarkdown')?.value === true,
    },
  }
}

function parseDetails(declaration: Declaration, path: string, parser: ParserPort, settings: MetaBindSettings): Pick<ParsedDeclaration, 'diagnostics' | 'details'> {
  const { kind, source } = declaration
  switch (kind) {
    case 'INPUT': return parseInput(declaration, path, parser, settings)
    case 'VIEW': return parseView(source, path, parser)
    case 'embed': return { diagnostics: [], details: { kind: 'embed' } }
    case 'BUTTON': {
      const { data, diagnostics } = result(parser.buttonGroup(source))
      requireShape(Array.isArray(data.referencedButtonIds) && data.referencedButtonIds.every((id: unknown) => typeof id === 'string'))
      return { diagnostics, details: { kind: 'group', ids: data.referencedButtonIds } }
    }
    case 'button block': {
      const { data, diagnostics } = result(parser.button(source))
      if (data.config === undefined && diagnostics.some(({ level }) => level === 'error')) return { diagnostics }
      return { diagnostics, details: { kind: 'button', config: buttonConfig(data.config) } }
    }
    case 'JS view': {
      const { data, diagnostics } = result(parser.jsView(source, path))
      requireShape(Array.isArray(data.bindTargetMappings) && typeof data.code === 'string' && typeof data.hidden === 'boolean')
      const targets = data.bindTargetMappings.map((mapping: unknown) => {
        requireShape(record(mapping) && typeof mapping.name === 'string')
        return { name: mapping.name, target: bindTarget(mapping.bindTarget) }
      })
      return { diagnostics, details: { kind: 'js', targets, writeTo: optionalTarget(data.writeToBindTarget) } }
    }
    default: return { diagnostics: [{ level: 'error', effect: 'Unknown declaration.' }] }
  }
}

export function parseDeclaration(declaration: Declaration, path: string, parser: ParserPort, settings: MetaBindSettings): ParsedDeclaration {
  if (declaration.problem) return { ...declaration, diagnostics: [{ level: 'error', effect: declaration.problem }] }
  return { ...declaration, ...parseDetails(declaration, path, parser, settings) }
}
