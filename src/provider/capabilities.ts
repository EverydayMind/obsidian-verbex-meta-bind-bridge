import { record, type MetaBindSettings, type ParserPort } from '../metabind/parse'
import type { MetaBindStatus } from './hostSupport'
import type { ToolName } from './protocol'

const NOTE_FIELDS_API = {
    parseBindTarget: 'api.parseBindTarget',
    input: 'api.mb.inputFieldParser.fromStringAndValidate',
    viewSyntax: 'api.mb.viewFieldParser.fromString',
    view: 'api.mb.viewFieldParser.fromStringAndValidate',
    jsView: 'api.mb.jsViewFieldParser.fromStringAndValidate',
    button: 'api.mb.buttonParser.fromString',
    buttonGroup: 'api.mb.buttonParser.fromGroupString',
}
export const REQUIRED_API = { note_fields: NOTE_FIELDS_API, meta_bind_guide: NOTE_FIELDS_API } satisfies Record<ToolName, Record<keyof ParserPort, string>>

export type Resolved =
  | { ok: true; parser: ParserPort; settings: MetaBindSettings; version?: string; math?: unknown }
  | { ok: false; problem: 'disabled' | 'not_ready' | 'api_missing'; version?: string; missing?: string[] }

export function resolveMetaBind(status: MetaBindStatus, tool: ToolName): Resolved {
  const { state, version, plugin } = status
  if (state === 'missing') return { ok: false, problem: 'disabled' }
  if (state === 'not_ready' || !plugin) return { ok: false, problem: 'not_ready', version }

  const methods: Partial<ParserPort> = {}
  const missing: string[] = []
  try {
    for (const [port, member] of Object.entries(REQUIRED_API[tool])) {
      const keys = member.split('.')
      const key = keys.pop()!
      const receiver = keys.reduce<unknown>((value, part) => record(value) ? value[part] : undefined, plugin)
      const fn = record(receiver) ? receiver[key] : undefined
      if (typeof fn !== 'function') {
        missing.push(member)
      } else {
        const method = fn as (source: string, path?: string) => unknown
        methods[port as keyof ParserPort] = (source: string, path?: string): unknown =>
          path === undefined ? method.call(receiver, source) : method.call(receiver, source, path)
      }
    }
    const settings = plugin.settings
    if (!record(settings)) missing.push('settings')
    if (missing.length) return { ok: false, problem: 'api_missing', version, missing }
    const api = record(plugin.api) ? plugin.api : undefined
    const mb = record(api?.mb) ? api.mb : undefined
    return { ok: true, version, parser: methods as ParserPort, settings: settings as MetaBindSettings, math: mb?.math }
  } catch {
    return { ok: false, problem: 'api_missing', version }
  }
}
