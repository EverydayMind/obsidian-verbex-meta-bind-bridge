import { versionAtLeast, type PluginLoaded } from '../metabind/dependencies'
import { record } from '../metabind/parse'
import type { Resolved } from '../provider/capabilities'
import { DEPENDENCIES, SETTINGS, type DependencyId } from './facts'

export type DisplayList = { values: string[]; rest: number; all: string[] }
export type GuideEnvironment = { metaBindVersion?: string; dependencies: Record<DependencyId, { state: 'on' | 'older' | 'off'; version?: string; minimum?: string }>; settings: Record<string, boolean | number | string | DisplayList> }
const escape = (s: string) => Array.from(s, c => { const code = c.charCodeAt(0); return code >= 32 && code !== 127 ? c : c === '\n' ? '\\n' : c === '\t' ? '\\t' : `\\u${code.toString(16).padStart(4, '0')}` }).join('')
export function readGuideEnvironment(ports: { pluginLoaded: PluginLoaded }, resolved: Extract<Resolved, {ok: true}>): GuideEnvironment {
  const dependencies = {} as GuideEnvironment['dependencies']
  for (const id of Object.keys(DEPENDENCIES) as DependencyId[]) {
    const loaded = ports.pluginLoaded(id)
    dependencies[id] = !loaded ? { state: 'off' } : versionAtLeast(loaded.version, DEPENDENCIES[id].minimum) ? { state: 'on', version: loaded.version } : { state: 'older', version: loaded.version, minimum: DEPENDENCIES[id].minimum }
  }
  const settings: GuideEnvironment['settings'] = {}
  for (const [key, fact] of Object.entries(SETTINGS)) {
    let value: unknown
    try { value = (resolved.settings as Record<string, unknown>)[key] } catch { settings[key] = 'unknown'; continue }
    if (fact.kind === 'folders' || fact.kind === 'templates') {
      if (!Array.isArray(value)) { settings[key] = 'unknown'; continue }
      const names = value.map(v => typeof v === 'string' && fact.kind === 'folders' ? v : record(v) && typeof v[key === 'inputFieldTemplates' ? 'name' : 'id'] === 'string' ? v[key === 'inputFieldTemplates' ? 'name' : 'id'] as string : undefined)
      if (names.some(v => v === undefined)) { settings[key] = 'unknown'; continue }
      const all = names as string[]
      settings[key] = { all, values: all.slice(0, 10).map(v => { const e = escape(v); return e.length > 80 ? e.slice(0, 79) + '\u2026' : e }), rest: Math.max(0, all.length - 10) }
    } else settings[key] = typeof value === (fact.kind === 'text' ? 'string' : fact.kind) && (typeof value !== 'number' || Number.isFinite(value)) ? value as boolean | number | string : 'unknown'
  }
  return { metaBindVersion: resolved.version, dependencies, settings }
}
