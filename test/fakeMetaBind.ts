import { vi } from 'vitest'
import type { BindTarget, MetaBindSettings, RecordValue } from '../src/metabind/parse'
import type { BridgePorts } from '../src/provider/provider'
import { buttonActionDiagnostics } from '../src/metabind/buttonActionKeys'

export const PATH = 'Projects/Alpha.md'
export const OTHER = 'Projects/Beta.md'
export const inline = (source: string) => '`' + source + '`'
export const fence = (language: string, source: string) => ['```' + language, source, '```'].join('\n')
export const errors = (...items: unknown[]) => ({ errorCollection: { errors: items } })
const diagnostic = (errorLevel: 'ERROR' | 'WARNING', cause: string) =>
  Object.assign(new Error(cause), { errorLevel, effect: 'Failed to parse', cause, positionContext: 'at declaration' })
const syntaxError = (cause: string) => Object.assign(diagnostic('ERROR', cause), {
  type: 'MB_PARSINOM', effect: 'Failed to parse. Check that your syntax is correct.',
})

function targetSyntax(source: string) {
  const [, storageType = 'frontmatter', note = '', property] = /^(?:([\p{L}_$][\p{L}\p{N}_$-]*)\^)?(?:([^{}\[\]#^|:?]*)#)?(.*)$/u.exec(source)!
  const access = /(\.?)([\p{L}_$][\p{L}\p{N}_$-]*)|\[(?:(\d+)|"((?:\\.|[^"\\])*)")\]/uy
  const path: BindTarget['storageProp']['path'] = []
  let offset = 0
  while (offset < property.length) {
    const match = access.exec(property)
    if (!match || (match[2] !== undefined && Boolean(match[1]) !== (offset > 0))) break
    const [, , identifier, index, key] = match
    path.push(index === undefined
      ? { type: 'object', prop: identifier ?? key.replace(/\\(['\\])/g, '$1'), index: 0 }
      : { type: 'array', prop: '', index: Number(index) })
    offset = access.lastIndex
  }
  if (!path.length || offset !== property.length) throw syntaxError('Expected a bind target property path')
  return { storageType, note, storageProp: { path } }
}

function resolveTarget({ storageType, note, storageProp }: ReturnType<typeof targetSyntax>, origin: string): BindTarget {
  if (note === 'Missing' || note === '없는 노트') throw diagnostic('ERROR', "Bind target file path '" + note + "' not found.")
  const storagePath = ['scope', 'globalMemory'].includes(storageType) ? '' : note ? `Projects/${note}.md` : origin
  return { storageType, storagePath, storageProp }
}

export function target(source: string, origin = PATH): BindTarget {
  return resolveTarget(targetSyntax(source), origin)
}

const arg = (type: string, value: unknown) => ({ value, getConfig() { return { type } } })
function literal(value: string): unknown {
  if (value.startsWith("'")) return value.slice(1, -1).replace(/\\(['\\])/g, '$1')
  // Meta Bind 1.5.1 takes only single quotes as delimiters: double quotes stay in the value.
  if (value.startsWith('"')) return value
  try { return JSON.parse(value) } catch { return value }
}

function inputArguments(source: string) {
  const grammar = /([\p{L}_$][\p{L}\p{N}_$-]*)(?:\(((?:'(?:\\.|[^'\\])*'|[^()'])*)\))?[ \t]*(, *|$)/uy
  const args: [string, unknown][] = []
  let offset = 0
  while (offset < source.length) {
    const match = grammar.exec(source)
    if (!match || (match[3] && grammar.lastIndex === source.length)) throw syntaxError('Expected an input field argument')
    const first = /^(?:'(?:\\.|[^'\\])*'|[^,]+)/.exec(match[2]?.trim() ?? '')?.[0]
    args.push([match[1], literal(first?.trim() ?? '')])
    offset = grammar.lastIndex
  }
  return args
}

// Parser return objects mirror the 1.5.1 probe and source. The grammar here is only for the test cases.
export function fakeMetaBind(parseYaml: (source: string) => unknown = JSON.parse) {
  let noteExists = (path: string) => path === PATH || path === OTHER || path.startsWith('templates')
  const forbidden = vi.fn(() => { throw new Error('A Meta Bind side-effect API was called') })
  const settings: MetaBindSettings = {
    excludedFolders: ['templates'], buttonTemplates: [], enableJs: false,
    viewFieldDisplayNullAsEmpty: false, ignoreCodeBlockRestrictions: false,
  }
  const view = (source: string) => /^VIEW\[(.*?)\]\s*(?:\[([^:(\]]*(?:\(.*\))?)\s*(?::(.+))?\])?$/.exec(source)
  const api = {
    setMetadata: forbidden, updateMetadata: forbidden, getMetadata: forbidden, subscribeToMetadata: forbidden,
    createInputFieldMountable: forbidden, createViewFieldMountable: forbidden,
    createButtonMountable: forbidden, createButtonGroupMountable: forbidden,
    createJsViewFieldMountable: forbidden, createEmbedMountable: forbidden,
    createTableMountable: forbidden, createExcludedMountable: forbidden, wrapInMDRC: forbidden, mathJSImport: forbidden,
    parseBindTarget: vi.fn(function (this: object, source: string, path: string): BindTarget {
      if (this !== api) throw new Error('Parser receiver was lost')
      return target(source, path)
    }),
    mb: {
      parseTemplates: forbidden, setSettings: forbidden, executeButton: forbidden,
      inputFieldParser: {
        fromStringAndValidate(source: string, path: string) {
          const container = { arguments: [] as ReturnType<typeof arg>[] }
          const invalid = (error: unknown) => ({
            inputFieldType: 'invalid', argumentContainer: container, bindTarget: undefined, ...errors(error),
          })
          // INPUT[name][overrides] uses the input field template "name" from the settings, as Meta Bind does.
          const templated = /^INPUT\[([^[\]():]+)\]\[(.*)\]$/.exec(source)
          const templates = (settings as { inputFieldTemplates?: Array<{ name: string; declaration: string }> }).inputFieldTemplates
          const template = templated ? templates?.find((t) => t.name === templated[1].trim()) : undefined
          const expanded = template && templated ? `${template.declaration.slice(0, -1)}${templated[2]}]` : source
          const match = /^INPUT\[\s*([\p{L}_$][\p{L}\p{N}_$-]*)(?:\((.*)\))?\s*(?::(.+))?\]$/u.exec(expanded)
          if (!match) return invalid(syntaxError('Expected INPUT'))
          const [, name, args = '', binding] = match
          let parsedArgs
          let parsedTarget
          try {
            parsedArgs = inputArguments(args.trim())
            parsedTarget = binding === undefined ? undefined : targetSyntax(binding.trim())
          } catch (error) {
            return invalid(error)
          }
          const inputFieldType = name === 'toogle' || name === 'dateTim' || name === 'zzzzzz' ? 'invalid' : name
          const diagnostics: unknown[] = []
          if (!noteExists(path)) diagnostics.push(diagnostic('ERROR', `Failed to parse bind target. Bind target file path '${path}' not found.`))
          if (inputFieldType === 'invalid') diagnostics.push(diagnostic('ERROR', 'Unknown field kind'))
          for (const [name, value] of parsedArgs) {
            if (!['option', 'minValue', 'maxValue', 'stepSize', 'onValue', 'offValue', 'defaultValue', 'optionSource', 'optionQuery', 'placeholder'].includes(name)) {
              diagnostics.push(diagnostic('WARNING', `Expected an input field argument type but received '${name}'`))
            } else container.arguments.push(arg(name, value))
          }
          let bindTarget
          try {
            if (parsedTarget) bindTarget = resolveTarget(parsedTarget, path)
          } catch (error) {
            diagnostics.push(error)
          }
          return { inputFieldType, argumentContainer: container, bindTarget, ...errors(...diagnostics) }
        },
      },
      viewFieldParser: {
        fromString(source: string) {
          const match = view(source)
          const [, expression = '', type = 'math', writeTo] = match ?? []
          return {
            viewFieldType: { value: type }, templateDeclaration: [expression], arguments: [],
            writeToBindTarget: writeTo === undefined ? undefined : { storageProp: [{ prop: { value: writeTo }, type: 'object' }] },
            ...errors(...(match ? [] : [diagnostic('ERROR', 'Expected a VIEW declaration')])),
          }
        },
        fromStringAndValidate(source: string, path: string) {
          const [, template, type = 'math', writeTo] = view(source)!
          const expression = template.replace(/\\([\[\]])/g, '$1')
          let parts: (string | BindTarget)[] = []
          const diagnostics: unknown[] = []
          if (!noteExists(path)) diagnostics.push(diagnostic('ERROR', `Failed to parse bind target. Bind target file path '${path}' not found.`))
          if (type.split('(')[0] === 'progressBar') diagnostics.push(diagnostic('ERROR', "Encountered invalid identifier. Expected a view field type but received 'progressBar'."))
          try {
            let offset = 0
            for (const match of expression.matchAll(/\{([^}]+)\}/g)) {
              parts.push(expression.slice(offset, match.index), target(match[1], path))
              offset = match.index + match[0].length
            }
            parts.push(expression.slice(offset))
          } catch (error) {
            parts = []
            diagnostics.push(error)
          }
          const markdown = /\brenderMarkdown\b(?:\((true|false)\))?/.exec(type)
          return {
            viewFieldType: type.split('(')[0], templateDeclaration: parts,
            argumentContainer: { arguments: markdown ? [arg('renderMarkdown', markdown[1] !== 'false')] : [] },
            writeToBindTarget: writeTo === undefined ? undefined : target(writeTo, path), ...errors(...diagnostics),
          }
        },
      },
      jsViewFieldParser: {
        fromStringAndValidate(source: string, path: string) {
          try {
            const declaration = /^((?:\{[^}]+\}(?: and children)? as [\p{L}_$][\p{L}\p{N}_$-]*\s+)*)(?:save to \{([^}]+)\}\s*)?(?:(hidden)\s*)?---([\s\S]*)$/u.exec(source)
            if (!declaration) throw syntaxError('Expected a JS view declaration')
            const [, mappings, writeTo, hidden, code] = declaration
            return {
              bindTargetMappings: [...mappings.matchAll(/\{([^}]+)\}(?: and children)? as (\S+)/g)].map(([, binding, name]) =>
                ({ name, bindTarget: target(binding, path) })),
              code, hidden: hidden !== undefined, writeToBindTarget: writeTo === undefined ? undefined : target(writeTo, path), ...errors(),
            }
          } catch (error) {
            return { bindTargetMappings: [], code: '', hidden: false, writeToBindTarget: undefined, ...errors(error) }
          }
        },
      },
      buttonParser: {
        fromString(source: string) {
          const raw = parseYaml(source) as RecordValue
          const invalid = buttonActionDiagnostics(raw).some(({ effect }) => !effect.includes('has keys Meta Bind does not know') || effect.includes('This action has no'))
          if (invalid) return { config: undefined, ...errors(diagnostic('ERROR', 'The validation for the button config failed')) }
          const clean = (action: RecordValue): RecordValue => Object.fromEntries(
            Object.entries(action).filter(([key]) => key !== 'extra' &&
              (action.type !== 'createNote' || !['template', 'templateFile', 'templatePath'].includes(key))),
          )
          const config = Object.fromEntries(Object.entries(raw).filter(([key]) => key !== 'unknownKey'))
          if (Array.isArray(config.actions)) config.actions = config.actions.map(clean)
          if (config.action) config.action = clean(config.action as RecordValue)
          return { config, ...errors() }
        },
        fromGroupString(source: string) {
          const group = /^BUTTON\[([^\[\]\^]*)\]$/.exec(source)
          const ids = group?.[1].split(',').map((id) => id.trim())
          if (group?.[0] !== source || !ids || ids.some((id) => !id)) {
            return { referencedButtonIds: [], ...errors(syntaxError('Expected a BUTTON group with non-empty ids')) }
          }
          return { referencedButtonIds: ids, ...errors() }
        },
      },
    },
  }
  return { api, settings, manifest: { version: '1.5.1' }, forbidden, setNoteExists: (exists: (path: string) => boolean) => { noteExists = exists } }
}

export function ports(overrides: Partial<BridgePorts> = {}, plugin = fakeMetaBind()): BridgePorts {
  plugin.setNoteExists(overrides.noteExists ?? ((path) => path === PATH || path === OTHER || path.startsWith('templates')))
  return {
    hostSupported: () => true, answerCheckSupported: () => false, savedNoteHintSupported: () => false, metaBind: () => ({ state: 'ready', version: '1.5.1', plugin }),
    anyNotePath: () => PATH, pluginLoaded: () => undefined,
    locale: () => 'en', noteExists: (path) => path === PATH || path.startsWith('templates'),
    findNotesByBasename: () => [],
    readNote: async () => inline('INPUT[toggle:done]'),
    frontmatter: (path) => path === OTHER ? { progress: 60 } : { progress: 120, done: true, spent: 3200, budget: 5000, rows: [{ status: 'done' }] },
    resolveLink: (link) => link === 'Beta' ? OTHER : undefined,
    parseYaml: JSON.parse,
    ...overrides,
  }
}
