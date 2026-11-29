import { vi } from 'vitest'
import type { BindTarget, MetaBindSettings, RecordValue } from '../src/metabind/parse'
import type { BridgePorts } from '../src/provider/provider'

export const PATH = 'Projects/Alpha.md'
export const OTHER = 'Projects/Beta.md'
export const inline = (source: string) => '`' + source + '`'
export const fence = (language: string, source: string) => ['```' + language, source, '```'].join('\n')
export const errors = (...items: unknown[]) => ({ errorCollection: { errors: items } })
const diagnostic = (errorLevel: 'ERROR' | 'WARNING', cause: string) =>
  Object.assign(new Error(cause), { errorLevel, effect: 'Failed to parse', cause, positionContext: 'at declaration' })

export function target(source: string, origin = PATH): BindTarget {
  const [storageType, binding] = source.includes('^') ? source.split('^', 2) : ['frontmatter', source]
  const [note, prop] = binding.includes('#') ? binding.split('#', 2) : ['', binding]
  if (note === 'Missing' || note === '없는 노트') throw diagnostic('ERROR', "Bind target file path '" + note + "' not found.")
  const storagePath = ['scope', 'globalMemory'].includes(storageType) ? '' : note ? `Projects/${note}.md` : origin
  return { storageType, storagePath, storageProp: { path: prop.split('.').map((part) => /^\[\d+\]$/.test(part)
    ? { type: 'array', prop: '', index: Number(part.slice(1, -1)) }
    : { type: 'object', prop: part, index: 0 }) } }
}

const arg = (type: string, value: unknown) => ({ value, getConfig() { return { type } } })
function literal(value: string): unknown {
  try { return JSON.parse(value) } catch { return value }
}

// Parser return objects mirror the 1.5.1 probe and source. The grammar here is only for the test cases.
export function fakeMetaBind(parseYaml: (source: string) => unknown = JSON.parse) {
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
          const match = /^INPUT\[([A-Za-z]+)(?:\((.*)\))?(?::(.+))?\]$/.exec(source)
          const container = { arguments: [] as ReturnType<typeof arg>[] }
          if (!match) return { inputFieldType: 'invalid', argumentContainer: container, ...errors(diagnostic('ERROR', 'Expected INPUT')) }
          const [, name, args = '', binding] = match
          const inputFieldType = name === 'toogle' || name === 'dateTim' || name === 'zzzzzz' ? 'invalid' : name
          const diagnostics: Error[] = []
          if (inputFieldType === 'invalid') diagnostics.push(diagnostic('ERROR', 'Unknown field kind'))
          for (const [, name, value] of args.matchAll(/(?:^|,\s*)([^,()]+)(?:\(([^()]*)\))?/g)) {
            if (!['option', 'minValue', 'maxValue', 'stepSize', 'onValue', 'offValue', 'defaultValue', 'optionSource', 'optionQuery'].includes(name)) {
              diagnostics.push(diagnostic('WARNING', `Expected an input field argument type but received '${name}'`))
            } else container.arguments.push(arg(name, literal(value?.split(',')[0] ?? '')))
          }
          return { inputFieldType, argumentContainer: container, bindTarget: binding && target(binding, path), ...errors(...diagnostics) }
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
          const parts: (string | BindTarget)[] = []
          let offset = 0
          for (const match of expression.matchAll(/\{([^}]+)\}/g)) {
            parts.push(expression.slice(offset, match.index), target(match[1], path))
            offset = match.index + match[0].length
          }
          parts.push(expression.slice(offset))
          return {
            viewFieldType: type.split('(')[0], templateDeclaration: parts,
            argumentContainer: { arguments: type.includes('renderMarkdown') ? [arg('renderMarkdown', true)] : [] },
            writeToBindTarget: writeTo === undefined ? undefined : target(writeTo, path), ...errors(),
          }
        },
      },
      jsViewFieldParser: {
        fromStringAndValidate(source: string, path: string) {
          return {
            bindTargetMappings: [{ name: 'extern', bindTarget: target('Beta#progress', path) }],
            code: source, hidden: false, writeToBindTarget: target('total', path), ...errors(),
          }
        },
      },
      buttonParser: {
        fromString(source: string) {
          const raw = parseYaml(source) as RecordValue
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
          const body = source.slice(7, -1).trim()
          return { referencedButtonIds: body ? body.split(',').map((id) => id.trim()) : [], ...errors() }
        },
      },
    },
  }
  return { api, settings, manifest: { version: '1.5.1' }, forbidden }
}

export function ports(overrides: Partial<BridgePorts> = {}, plugin = fakeMetaBind()): BridgePorts {
  return {
    hostSupported: () => true, metaBind: () => ({ state: 'ready', version: '1.5.1', plugin }),
    locale: () => 'en', noteExists: (path) => path === PATH || path.startsWith('templates'),
    findNotesByBasename: () => [],
    readNote: async () => inline('INPUT[toggle:done]'),
    frontmatter: (path) => path === OTHER ? { progress: 60 } : { progress: 120, done: true, spent: 3200, budget: 5000, rows: [{ status: 'done' }] },
    resolveLink: (link) => link === 'Beta' ? OTHER : undefined,
    parseYaml: JSON.parse,
    ...overrides,
  }
}
