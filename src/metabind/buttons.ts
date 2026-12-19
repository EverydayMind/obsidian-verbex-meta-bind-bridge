import { DEPENDENCIES } from '../guide/facts'
import { ignoredButtonKeyHint } from './hints'
import { bindTarget, record, requireShape, thrownDiagnostic, type ButtonConfig, type Diagnostic, type ParsedDeclaration, type ParserPort, type RecordValue } from './parse'
import { describeTarget } from './values'
import { dependencyAvailable, jsDependency, type PluginLoaded } from './dependencies'

export type LinkPort = (link: string, sourcePath: string) => string | undefined
export type ButtonPorts = {
  parseYaml(source: string): unknown
  resolveLink: LinkPort
  addEvidence(path: string): void
  parser: ParserPort
  pluginLoaded: PluginLoaded
}

export function linkTarget(source: string, allowBare: boolean): string | undefined {
  const wiki = /^!?\[\[([^[\]|]+)(?:\|[^[\]]*)?\]\]$/.exec(source)
  const markdown = /^!?\[[^[\]]*\]\(([^()]*)\)$/.exec(source)
  const target = wiki?.[1] ?? markdown?.[1] ?? (allowBare && !/[[\]()]/.test(source) ? source : undefined)
  if (!target || /^[a-z][a-z\d+.-]*:/i.test(target) || target.startsWith('//')) return undefined
  return target
}

export function buttonIndex(blocks: ParsedDeclaration[], templates: unknown[]) {
  const templateIds = new Set<string>()
  for (const template of templates) {
    if (record(template) && typeof template.id === 'string' && template.id) templateIds.add(template.id)
  }
  const local = new Map<string, number>()
  const conflicts = new Map<ParsedDeclaration, Diagnostic>()
  for (const block of blocks) {
    if (block.details?.kind !== 'button' || block.diagnostics.some(({ level }) => level === 'error')) continue
    const id = block.details.config.id
    if (!id) continue
    if (templateIds.has(id)) {
      conflicts.set(block, { level: 'error', effect: 'Meta Bind fails to register this button (a button template has the same id).' })
      continue
    }
    if (local.has(id)) conflicts.set(block, { level: 'warning', effect: `Duplicate id ${JSON.stringify(id)}; the later block replaces the earlier.` })
    local.set(id, block.line)
  }
  return { templateIds, local, conflicts }
}

export function describeGroup(ids: string[], index: ReturnType<typeof buttonIndex>, draft: boolean): { facts: string[]; diagnostics: Diagnostic[] } {
  const facts: string[] = []
  const diagnostics: Diagnostic[] = []
  for (const id of ids) {
    if (index.templateIds.has(id)) facts.push(`${JSON.stringify(id)} → Meta Bind settings buttonTemplates.`)
    else if (index.local.has(id)) facts.push(`${JSON.stringify(id)} → button block on L${index.local.get(id)} in this ${draft ? 'text' : 'note'}.`)
    else diagnostics.push({ level: 'error', effect: `${JSON.stringify(id)}: Meta Bind shows 'Button ID not Found'.` })
  }
  if (!ids.length) facts.push('No referenced button IDs.')
  return { facts, diagnostics }
}

export function hiddenButtonWarning(id: string | undefined, references: ReadonlySet<string>, excluded: boolean, replaced: boolean): Diagnostic | undefined {
  if (excluded) return {
    level: 'warning', effect: 'this note is in a Meta Bind excluded folder, so BUTTON[...] lines are not rendered and this hidden button is not visible',
    cause: 'move the note out of the excluded folder, or remove hidden',
  }
  if (replaced) return {
    level: 'warning', effect: 'hidden: true and a later block with the same id replaces it, so this button is never shown',
    cause: 'use a different id, or remove this block',
  }
  if (!id) return {
    level: 'warning', effect: 'hidden: true without an id: nothing can show this button',
    cause: 'add an id and a BUTTON[id] line, or remove hidden',
  }
  if (references.has(id)) return undefined
  return {
    level: 'warning', effect: `hidden: true and no \`BUTTON[${id}]\` line in this note shows it, so the button is not visible`,
    cause: `add ${id} to a BUTTON[...] line, or remove hidden`,
  }
}

function ignoredKeys(raw: unknown, config: RecordValue, actionType?: string, loaded?: PluginLoaded): Diagnostic[] {
  if (!record(raw)) return []
  const location = actionType ? `${/^[aeiou]/i.test(actionType) ? 'an' : 'a'} ${actionType} option` : 'a button option'
  return Object.keys(raw).filter((key) => !Object.hasOwn(config, key)).map((key) => ({
    level: 'warning', effect: `key '${key}' is not ${location}; Meta Bind ignores it`, cause: ignoredButtonKeyHint(actionType, key, loaded && dependencyAvailable(loaded, 'templater-obsidian', DEPENDENCIES['templater-obsidian'].minimum)),
  }))
}

function stringField(action: RecordValue, key: string): string {
  const value = action[key]
  requireShape(typeof value === 'string')
  return value
}

function describeAction(action: RecordValue, path: string, jsEnabled: boolean, ports: ButtonPorts, diagnostics: Diagnostic[]): string {
  const noJs = 'does nothing while Meta Bind JavaScript is off'
  if ((action.type === 'templaterCreateNote' || action.type === 'runTemplaterFile' || action.templater === true) &&
    !dependencyAvailable(ports.pluginLoaded, 'templater-obsidian', DEPENDENCIES['templater-obsidian'].minimum)) diagnostics.push({
    level: 'warning', effect: `uses Templater, which is not loaded in this vault (Meta Bind needs ${DEPENDENCIES['templater-obsidian'].name} ${DEPENDENCIES['templater-obsidian'].minimum} or later) — this action fails when the button is pressed`,
  })
  if (action.type === 'js' || action.type === 'inlineJS' || (action.type === 'updateMetadata' && action.evaluate === true)) {
    const warning = jsDependency(jsEnabled, ports.pluginLoaded)
    if (warning) diagnostics.push(warning)
  }
  switch (action.type) {
    case 'command': return `runs a command ${stringField(action, 'command')}`
    case 'js':
      return jsEnabled ? `runs JavaScript from ${stringField(action, 'file')} (needs JS Engine)` : noJs
    case 'inlineJS': return jsEnabled ? 'runs JavaScript (needs JS Engine)' : noJs
    case 'updateMetadata': {
      const source = stringField(action, 'bindTarget')
      requireShape(typeof action.evaluate === 'boolean')
      let rawTarget: unknown
      try {
        rawTarget = ports.parser.parseBindTarget(source, path)
      } catch (error) {
        diagnostics.push(thrownDiagnostic(error, 'Meta Bind could not validate this bind target.'))
        return action.evaluate && !jsEnabled ? noJs : 'cannot change metadata because the bind target is invalid'
      }
      const target = bindTarget(rawTarget)
      if (target.storagePath) ports.addEvidence(target.storagePath)
      const change = `changes ${target.storagePath ? `${target.storagePath} (${describeTarget(target)})` : describeTarget(target)}`
      if (!action.evaluate) return `${change} to ${JSON.stringify(stringField(action, 'value'))} (Meta Bind parses this literal)`
      return jsEnabled ? `runs JavaScript (needs JS Engine) and ${change}` : `${noJs}; when enabled, runs JavaScript and ${change}`
    }
    case 'createNote':
      requireShape(action.folderPath === undefined || typeof action.folderPath === 'string')
      return `creates a note in ${action.folderPath || 'the vault root'} (${stringField(action, 'fileName')})`
    case 'templaterCreateNote':
    case 'runTemplaterFile': return `runs Templater ${stringField(action, 'templateFile')}${action.type === 'templaterCreateNote' ? ' to create a note' : ''}`
    case 'replaceInNote':
    case 'replaceSelf':
    case 'regexpReplaceInNote':
    case 'insertIntoNote': return `changes ${path}${action.templater === true ? ' using Templater' : ''}`
    case 'open': {
      const link = stringField(action, 'link')
      const target = linkTarget(link, true)
      const destination = target && ports.resolveLink(target, path)
      if (destination) ports.addEvidence(destination)
      return `opens ${link}${destination && destination !== link ? ` (${destination})` : ''}`
    }
    case 'input': return `types text ${JSON.stringify(stringField(action, 'str'))}`
    case 'sleep':
      requireShape(typeof action.ms === 'number')
      return `waits ${action.ms} ms`
    default:
      diagnostics.push({ level: 'warning', effect: 'The Bridge could not describe this action.' })
      return `action type ${String(action.type)} is not known to this Bridge (checked with Meta Bind 1.5.x)`
  }
}

export function inspectButton(config: ButtonConfig, source: string, path: string, jsEnabled: boolean, ports: ButtonPorts) {
  const raw = ports.parseYaml(source)
  const diagnostics = ignoredKeys(raw, config)
  const id = config.id === undefined ? 'none' : JSON.stringify(config.id)
  const facts = [`Label ${JSON.stringify(config.label)}; id ${id}; hidden ${config.hidden === true}.`]
  const actions = Array.isArray(config.actions) ? config.actions : [config.action]
  const rawActions = record(raw) ? (Array.isArray(raw.actions) ? raw.actions : [raw.action]) : []
  actions.forEach((action: unknown, index) => {
    requireShape(record(action) && typeof action.type === 'string')
    diagnostics.push(...ignoredKeys(rawActions[index], action, action.type, ports.pluginLoaded))
    facts.push(`Action ${index + 1} (${action.type}): ${describeAction(action, path, jsEnabled, ports, diagnostics)}.`)
  })
  return { diagnostics, facts }
}
