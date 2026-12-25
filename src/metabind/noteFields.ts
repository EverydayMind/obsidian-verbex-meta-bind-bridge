import { MAX_PATH_CHARS, MAX_TEXT_CHARS } from '../provider/descriptor'
import { buttonIndex, describeGroup, hiddenButtonWarning, inspectButton, linkTarget, type ButtonPorts } from './buttons'
import { parseDeclaration, range, record, requireShape, type BindTarget, type Diagnostic, type MetaBindSettings, type ParsedDeclaration, type ParserPort } from './parse'
import { CORRECTED_MARKDOWN, SAME_TEXT, exampleCall, report, type ReportEntry } from './report'
import { scanDeclarations } from './scan'
import { describeTarget, propertyPath, showValue, similarProperty, storedValue, TEMPORARY, type FrontmatterPort } from './values'
import { evaluateText, type ViewPart } from './viewEval'
import { viewDelimiterDiagnostic, viewDisplay } from './viewDisplay'
import { viewStaticCheck } from './viewStaticCheck'
import { jsDependency } from './dependencies'
import { nestedBlocks, yamlId } from './nestedBlocks'
import { buttonActionDiagnostics } from './buttonActionKeys'
import { writeLoops } from './writeLoops'
import { trailingCandidate, transferTrailingDiagnostics } from './trailingText'

export const MAX_EVIDENCE_PATHS = 150
const EXAMPLE_PATH = 'Projects/Alpha.md'

export type NotePorts = Pick<ButtonPorts, 'parseYaml' | 'resolveLink' | 'pluginLoaded'> & {
  noteExists(path: string): boolean
  findNotesByBasename(lowercaseBasename: string): string[]
  readNote(path: string): Promise<string>
  frontmatter: FrontmatterPort
}

export class NoteFieldsError extends Error {
  constructor(
    readonly code: 'INVALID_ARGUMENT' | 'NOT_FOUND' | 'SOURCE_LIMIT' | 'CANCELLED',
    message: string,
    readonly evidencePaths?: string[],
  ) {
    super(message)
  }
}

export function normalizeNotePath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const value = raw.trim().replace(/\\/g, '/').replace(/^\/+/, '')
  if (!value || value.length > MAX_PATH_CHARS || Array.from(value).some((char) => char.charCodeAt(0) < 32)) return undefined
  if (value.split('/').some((part) => part === '..' || part === '.' || part === '')) return undefined
  return /\.md$/i.test(value) ? value : undefined
}

export function noteFieldsArgs(args: unknown): { path: string; text?: string; fromLine?: number } {
  const reject = (message: string, path = EXAMPLE_PATH, draft = false): never => {
    throw new NoteFieldsError('INVALID_ARGUMENT', `${message} Use ${exampleCall(path, undefined, draft ? CORRECTED_MARKDOWN : undefined)}.`)
  }
  if (!record(args)) return reject('Arguments must be an object.')
  const path = normalizeNotePath(args.path)
  if (!path || (args.path as string).length > MAX_PATH_CHARS) return reject('path must be an existing vault-relative .md path of at most 512 characters.')
  const unknown = Object.keys(args).find((key) => !['path', 'text', 'from_line'].includes(key))
  if (unknown !== undefined) return reject(`Unknown argument ${JSON.stringify(unknown.slice(0, 80))}. Allowed keys are path, text, and from_line.`, path, typeof args.text === 'string')
  if (args.text !== undefined && (typeof args.text !== 'string' || args.text.length > MAX_TEXT_CHARS)) {
    return reject('text must be Markdown of at most 20,000 characters.', path, true)
  }
  const fromLine = args.from_line
  if (fromLine !== undefined && (typeof fromLine !== 'number' || !Number.isInteger(fromLine) || fromLine < 1)) {
    return reject('from_line must be an integer of 1 or greater.', path, args.text !== undefined)
  }
  return { path, text: args.text, fromLine }
}

type Inspection = {
  path: string
  draft: boolean
  excluded: boolean
  suppressRendering: boolean
  targets: FrontmatterPort
  settings: MetaBindSettings
  buttons: ReturnType<typeof buttonIndex>
  ports: ButtonPorts
  math?: unknown
  invalidButtons: Map<string, number>
  nestedIds: ReturnType<typeof nestedBlocks>['ids']
}

function valueFacts(target: BindTarget, context: Inspection, reference = false): { value: unknown; fact: string } {
  if (target.storagePath) context.ports.addEvidence(target.storagePath)
  const value = storedValue(target, context.targets)
  if (target.storageType !== 'frontmatter') return { value, fact: `${describeTarget(target)} — ${TEMPORARY}` }
  if (reference && value === undefined) {
    const hint = similarProperty(target, context.targets)
    return {
      value,
      fact: `{${propertyPath(target)}} has no value in ${target.storagePath}${hint ? ` (similar property there: ${hint})` : ''}`,
    }
  }
  return { value, fact: `${describeTarget(target)} — stored value: ${showValue(value)}` }
}

function writeFact(target: BindTarget, context: Inspection): string {
  if (target.storagePath) context.ports.addEvidence(target.storagePath)
  return target.storageType === 'frontmatter' ? `${propertyPath(target)} in ${target.storagePath}` : describeTarget(target)
}

/** Meta Bind reads such a choice as a value of another kind, also in single quotes. */
const kindOf = (choice: string) => /^-?\d+(?:\.\d+)?$/.test(choice) ? 'a number' : /^(?:true|false)$/.test(choice) ? 'a true/false value' : /^null$/i.test(choice) ? 'an empty value' : undefined

/** Meta Bind takes only single quotes as delimiters: double quotes around a choice are saved in the property. */
function quotedOptionFact(values: unknown[]): string | undefined {
  const quoted = values.filter((item): item is string => typeof item === 'string' && /^"[^"]*"$/.test(item))
  if (!quoted.length) return undefined
  const inner = quoted[0].slice(1, -1), long = inner.length > 40, more = quoted.length - 1
  const plain = !inner || /[(),']/.test(inner) ? `'${inner.replace(/['\\]/g, '\\$&')}'` : inner, kind = kindOf(inner)
  const without = kind ? `Without them it is saved as ${kind}, not as text.` : `To save it without them, write ${long ? 'single quotes instead' : `${plain} in its place`}.`
  return `The double quotes in ${showValue(long ? `"${inner.slice(0, 40)}…` : quoted[0])}${more ? ` and in ${more} more choice${more > 1 ? 's' : ''}` : ''} are saved as part of the value. ${without}`
}

function inputFacts(details: Extract<NonNullable<ParsedDeclaration['details']>, { kind: 'input' }>, context: Inspection, diagnostics: Diagnostic[]): string[] {
  const { type, target, args, hints } = details
  const binding = target && valueFacts(target, context)
  const value = binding?.value
  const facts = [`Input type: ${type}.${binding ? '' : ' No bind target.'}`]
  if (binding) facts.push(binding.fact)
  if (target && value === undefined) {
    const similar = similarProperty(target, context.targets)
    if (similar) facts.push(`Similar existing property: ${similar}.`)
  }
  const options = args.filter((arg) => arg.name === 'option')
  const dynamic = args.filter((arg) => arg.name === 'optionQuery' || arg.name === 'optionSource')
  if (options.length) {
    const values = options.map((arg) => showValue(arg.value))
    let shown = values.length
    if (`Allowed options: ${values.join(', ')}.`.length > 900) {
      while (shown > 0 && `Allowed options: ${values.slice(0, shown).join(', ')}. (${values.length - shown} omitted)`.length > 900) shown--
    }
    facts.push(shown === values.length ? `Allowed options: ${values.join(', ')}.` : `Allowed options: ${values.slice(0, shown).join(', ')}. (${values.length - shown} omitted)`)
    const quoted = quotedOptionFact(options.map((arg) => arg.value))
    if (quoted) facts.push(quoted)
  }
  if (!context.suppressRendering && ['select', 'inlineSelect'].includes(type) && !dynamic.length && value !== undefined && value !== null &&
    !options.some((arg) => arg.value === value)) diagnostics.push({ level: 'warning', effect: 'Meta Bind shows no option selected.' })
  for (const source of dynamic) facts.push(`Options come from ${showValue(source.value)}; not listed.`)
  if (type === 'slider' || type === 'progressBar') {
    const [min, max, step] = range(args)
    facts.push(`Allowed range: ${min}–${max}, stepSize ${step}.`)
    const number = typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : value
    if (!context.suppressRendering && min < max && typeof number === 'number' && (number < min || number > max)) {
      diagnostics.push({ level: 'warning', effect: `Stored value is shown clamped to ${Math.max(min, Math.min(max, number))}.` })
    }
  }
  if (type === 'toggle') {
    const on = args.find((arg) => arg.name === 'onValue')?.value ?? true
    const off = args.find((arg) => arg.name === 'offValue')?.value ?? false
    facts.push(`Allowed values: onValue ${showValue(on)}, offValue ${showValue(off)}.`)
  }
  const fallback = args.find((arg) => arg.name === 'defaultValue')
  if (fallback) facts.push(`defaultValue ${showValue(fallback.value)} (display only).`)
  return [...facts, ...hints]
}

function inspect(declaration: ParsedDeclaration, context: Inspection, extra: Diagnostic[] = []): ReportEntry {
  const diagnostics = [...declaration.diagnostics, ...extra]
  const entry: ReportEntry = { declaration, diagnostics, facts: [] }
  const details = declaration.details
  if (!details) return entry
  const { facts } = entry
  const js = context.settings.enableJs === true
  switch (details.kind) {
    case 'input': facts.push(...inputFacts(details, context, diagnostics)); if (details.hints.length) entry.hints = [...details.hints]; break
    case 'view': {
      facts.push(`View type: ${details.type}.`)
      const parts: ViewPart[] = details.template.map((part) => {
        if (typeof part === 'string') return part
        const { value, fact } = valueFacts(part, context, true)
        facts.push(fact)
        if (part.storageType === 'frontmatter' && value === undefined) {
          diagnostics.push({ level: 'warning', effect: `Missing frontmatter property {${propertyPath(part)}}.` })
        }
        return { target: part, value }
      })
      if (details.writeTo && !context.suppressRendering) {
        facts.push(`This VIEW writes its result to ${writeFact(details.writeTo, context)} whenever a note containing it is shown and the result differs from the stored value.`)
        entry.runsOnRender = true
      }
      if (details.type === 'math') {
        const error = viewStaticCheck(context.math, parts, declaration.source)
        if (error) diagnostics.push(error)
      }
      const hasError = diagnostics.some(({ level }) => level === 'error')
      if (details.type === 'math') {
        if (!hasError && context.suppressRendering) {
          const error = viewDelimiterDiagnostic(parts)
          if (error) diagnostics.push(error)
        }
        if (!hasError && !context.suppressRendering) {
          const display = viewDisplay(parts, declaration.source, context.path, context.settings.viewFieldDisplayNullAsEmpty === true, details.writeTo ? writeFact(details.writeTo, context) : undefined)
          facts.push(...display.facts)
          if (display.diagnostic) diagnostics.push(display.diagnostic)
        }
      }
      if (details.type === 'text' && !hasError && !context.suppressRendering) {
        facts.push(`Display: ${evaluateText(parts, context.settings.viewFieldDisplayNullAsEmpty === true)}`)
        if (details.markdown) facts.push('Meta Bind renders this as Markdown.')
      }
      if (!context.suppressRendering && (details.type === 'link' || details.type === 'image')) facts.push('Display omitted: link and image rendering is not evaluated by this bridge.')
      break
    }
    case 'js': {
      const warning = jsDependency(js, context.ports.pluginLoaded, true)
      if (warning) diagnostics.push(warning)
      facts.push(`Runs JavaScript each time it is shown (needs JS Engine and Meta Bind JavaScript on; now ${js ? 'on' : 'off'}).`)
      entry.runsOnRender = true
      for (const { name, target } of details.targets) {
        if (target.storagePath) context.ports.addEvidence(target.storagePath)
        facts.push(`${name} → ${describeTarget(target)}${target.storageType === 'frontmatter' ? '' : ` — ${TEMPORARY}`}`)
      }
      if (details.writeTo) facts.push(`Writes its result to ${writeFact(details.writeTo, context)}.`)
      break
    }
    case 'group': {
      const group = describeGroup(details.ids, context.buttons, context.draft)
      for (const diagnostic of group.diagnostics) {
        const id = details.ids.find((candidate) => diagnostic.effect === `${JSON.stringify(candidate)}: Meta Bind shows 'Button ID not Found'.`)
        if (!id) continue
        const invalid = context.invalidButtons.get(id)
        const nested = context.nestedIds.get(id)
        if (invalid !== undefined) diagnostic.effect = `${JSON.stringify(id)}: the meta-bind-button block with this id (L${invalid}) is invalid, so Meta Bind shows 'Button ID not Found'. Fix L${invalid} first.`
        else if (nested) diagnostic.effect += ` A meta-bind-button block with id ${JSON.stringify(id)} is only inside the ${nested.fence} fence at L${nested.line} (shown as text).`
      }
      if (!context.suppressRendering) facts.push(...group.facts)
      diagnostics.push(...group.diagnostics)
      break
    }
    case 'button': {
      const info = inspectButton(details.config, declaration.source, context.path, js, context.ports)
      const conflict = context.buttons.conflicts.get(declaration)
      if (conflict) diagnostics.push(conflict)
      facts.push(...info.facts)
      diagnostics.push(...info.diagnostics)
      break
    }
    case 'embed': {
      const source = declaration.source.split('\n').map((line) => line.trim()).filter(Boolean)
      if (!source.length) {
        facts.push('Empty embed.')
        break
      }
      const target = source.length === 1 ? linkTarget(source[0], false) : undefined
      const destination = target && context.ports.resolveLink(target, context.path)
      if (destination) {
        context.ports.addEvidence(destination)
        facts.push(`${source[0]} embeds ${destination}; fields inside it bind to the embedding note.`)
        if (context.excluded) {
          diagnostics.push({ level: 'warning', effect: 'Meta Bind shows the embedded note here, but its inline fields, inline buttons and meta-bind blocks show "[META_BIND] This folder has been excluded in the settings": they render as part of this note, which is in an excluded folder (excluded folders setting).' })
          if (diagnostics.length === 1) entry.excludeFromFix = true
        }
      } else {
        diagnostics.push({ level: 'error', effect: target ? `Embed target ${target} was not found.` : 'A meta-bind-embed block needs one internal note link.' })
      }
      break
    }
  }
  return entry
}

export function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new NoteFieldsError('CANCELLED', 'The call was cancelled.')
}

export type NoteInspection = {
  path: string
  draft: boolean
  fromLine: number
  excluded: boolean
  excludedBy?: string
  scanned: number
  emptyDraft: boolean
  entries: ReportEntry[]
  evidencePaths: string[]
}

export async function inspectNote(ports: NotePorts, parser: ParserPort, settings: MetaBindSettings, args: ReturnType<typeof noteFieldsArgs>, options?: { maxEvidencePaths?: number }, signal?: AbortSignal, math?: unknown): Promise<NoteInspection> {
  const { path, text, fromLine = 1 } = args
  const maxEvidencePaths = options?.maxEvidencePaths ?? MAX_EVIDENCE_PATHS
  const draft = text !== undefined
  if (!ports.noteExists(path)) {
    const basename = path.slice(path.lastIndexOf('/') + 1, -3).toLowerCase()
    const candidates = [...ports.findNotesByBasename(basename)].sort().slice(0, 5)
    if (candidates.length) {
      const calls = candidates.map((candidate) =>
        `- ${JSON.stringify(candidate)} → ${exampleCall(candidate, args.fromLine, draft ? SAME_TEXT : undefined)}`)
      throw new NoteFieldsError('NOT_FOUND', `Note ${JSON.stringify(path)} was not found. Use a matching note path:\n${calls.join('\n')}`, candidates)
    }
    throw new NoteFieldsError('NOT_FOUND', `Note ${JSON.stringify(path)} was not found. Meta Bind checks bind targets against an existing note. Create the note first (it goes through approval), then call note_fields with path and text.`)
  }
  const markdown = text ?? await ports.readNote(path)
  checkCancelled(signal)
  const { excludedFolders = [], buttonTemplates = [] } = settings
  requireShape(Array.isArray(excludedFolders) && excludedFolders.every((folder) => typeof folder === 'string') && Array.isArray(buttonTemplates))
  const excludedBy = excludedFolders.find((folder) => path.startsWith(folder))
  const excluded = excludedBy !== undefined
  const evidence = new Set([path])
  const addEvidence = (source: string) => {
    evidence.add(source)
    if (evidence.size > maxEvidencePaths) {
      throw new NoteFieldsError('SOURCE_LIMIT', `This result refers to more than 150 notes. Check a smaller Markdown excerpt with ${exampleCall(path, undefined, CORRECTED_MARKDOWN)}.`)
    }
  }
  const parsed: ParsedDeclaration[] = []
  const writers: ParsedDeclaration[] = []
  const candidates = new Map<ParsedDeclaration, ParsedDeclaration>()
  const nested = nestedBlocks(markdown, draft, ports.parseYaml)
  const invalidButtons = new Map<string, number>()
  let scanned = 0
  const buttonBlocks: ParsedDeclaration[] = []
  const buttonReferences = new Set<string>()
  const addButtonReferences = ({ details, diagnostics }: ParsedDeclaration) => {
    if (details?.kind === 'group' && !diagnostics.some(({ level }) => level === 'error')) {
      for (const id of details.ids) buttonReferences.add(id)
    }
  }
  for (const declaration of scanDeclarations(markdown, draft)) {
    scanned++
    checkCancelled(signal)
    const reportable = draft || declaration.line >= fromLine
    const buttonBlock = declaration.kind === 'button block'
    if (!reportable && !buttonBlock && declaration.kind !== 'VIEW' && declaration.kind !== 'JS view' && (excluded || declaration.kind !== 'BUTTON' || declaration.problem)) continue
    const entry = parseDeclaration(declaration, path, parser, settings)
    const candidate = trailingCandidate(declaration, path, parser, settings)
    if (declaration.kind === 'JS view' || (declaration.kind === 'VIEW' && !excluded)) writers.push(candidate ?? entry)
    if (reportable && candidate) candidates.set(entry, candidate)
    if (buttonBlock && !entry.details && entry.diagnostics.some(({ level }) => level === 'error')) {
      const id = yamlId(declaration.source, ports.parseYaml)
      if (id && !invalidButtons.has(id)) invalidButtons.set(id, declaration.line)
      try {
        const diagnostics = buttonActionDiagnostics(ports.parseYaml(declaration.source))
        if (diagnostics.length) entry.diagnostics = diagnostics
      } catch { /* Preserve the parser diagnostic for invalid YAML. */ }
    }
    if (reportable) parsed.push(entry)
    if (buttonBlock) buttonBlocks.push(entry)
    if (!excluded && (reportable || buttonBlock || declaration.kind === 'BUTTON')) addButtonReferences(entry)
  }
  const loops = writeLoops(writers)
  const buttons = buttonIndex(buttonBlocks, buttonTemplates)
  const frontmatter = new Map<string, unknown>()
  const context: Inspection = {
    path, draft, excluded, suppressRendering: false, settings, buttons, math, invalidButtons, nestedIds: nested.ids,
    targets: (source) => {
      if (!frontmatter.has(source)) frontmatter.set(source, ports.frontmatter(source))
      return frontmatter.get(source)
    },
    ports: { parseYaml: ports.parseYaml, resolveLink: ports.resolveLink, pluginLoaded: ports.pluginLoaded, parser, addEvidence },
  }
  const entries: ReportEntry[] = []
  const hiddenButtons: { entry: ReportEntry; id: string | undefined; replaced: boolean }[] = []
  for (const declaration of parsed) {
    checkCancelled(signal)
    const candidate = candidates.get(declaration)
    const suppressRendering = excluded && ['INPUT', 'VIEW', 'BUTTON', 'meta-bind'].includes(declaration.kind)
    const fieldContext = { ...context, suppressRendering }
    const entry = inspect(declaration, fieldContext, loops.get(candidate ?? declaration))
    if (candidate) {
      const temporary = new Set<string>()
      const inside = inspect(candidate, { ...fieldContext, ports: { ...context.ports, addEvidence: (source) => { temporary.add(source) } } })
      entry.diagnostics.push(...transferTrailingDiagnostics(inside.diagnostics, temporary, evidence, maxEvidencePaths, addEvidence))
    }
    if (suppressRendering) {
      const additional = entry.diagnostics.length > 0
      entry.diagnostics.unshift({ level: 'warning', effect: 'Meta Bind does not show this field here: the note is in an excluded folder (excluded folders setting); it shows "[META_BIND] This folder has been excluded in the settings" in its place.' + (additional ? ' The problems below are what Meta Bind would show outside an excluded folder.' : '') })
      if (!additional) entry.excludeFromFix = true
    }
    entries.push(entry)
    const { details, line } = declaration
    if (details?.kind === 'button' && details.config.hidden === true && !entry.diagnostics.some(({ level }) => level === 'error')) {
      const { id } = details.config
      const lastLine = id ? buttons.local.get(id) : undefined
      hiddenButtons.push({ entry, id, replaced: lastLine !== undefined && lastLine > line })
    }
  }
  if (draft && !excluded && hiddenButtons.some(({ id, replaced }) => id && !replaced && !buttonReferences.has(id))) {
    const note = await ports.readNote(path)
    checkCancelled(signal)
    for (const declaration of scanDeclarations(note)) {
      checkCancelled(signal)
      if (declaration.kind === 'BUTTON' && !declaration.problem) {
        addButtonReferences(parseDeclaration(declaration, path, parser, settings))
      }
    }
  }
  for (const { entry, id, replaced } of hiddenButtons) {
    const warning = hiddenButtonWarning(id, buttonReferences, excluded, replaced)
    if (warning) entry.diagnostics.push(warning)
  }
  entries.push(...nested.entries.filter(({ declaration }) => draft || declaration.line >= fromLine))
  entries.sort((a, b) => a.declaration.line - b.declaration.line)
  scanned += nested.entries.length
  return { path, draft, fromLine, excluded, excludedBy, scanned, emptyDraft: text === '', entries, evidencePaths: [...evidence] }
}

export async function noteFields(ports: NotePorts, parser: ParserPort, settings: MetaBindSettings, args: ReturnType<typeof noteFieldsArgs>, signal?: AbortSignal, math?: unknown) {
  const { path, entries, draft, excluded, fromLine, scanned, emptyDraft, evidencePaths } = await inspectNote(ports, parser, settings, args, undefined, signal, math)
  return { text: report(path, entries, draft, excluded, fromLine, scanned, emptyDraft), evidencePaths }
}
