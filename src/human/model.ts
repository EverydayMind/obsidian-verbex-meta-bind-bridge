import type { NoteInspection } from '../metabind/noteFields'
import type { ReportEntry } from '../metabind/report'
import { TOPICS, SETTING_NOTES, type Example, type TopicId } from '../guide/content'
import { guideParts } from '../guide/render'
import type { GuideEnvironment } from '../guide/environment'
import type { ExampleVerdict } from '../guide/examples'
import { DEPENDENCIES, SETTINGS, type DependencyId } from '../guide/facts'
import type { HumanText } from './text'

export type Problem = { text: string; frame?: string }
type Banner = 'changed' | 'renamed' | 'deleted' | 'boundChanged'
const level = (e: ReportEntry): 'error' | 'warning' | 'ok' => e.diagnostics.some(d => d.level === 'error') ? 'error' : e.diagnostics.length ? 'warning' : 'ok'
const name = (path: string) => path.split('/').pop()?.replace(/\.md$/i, '') ?? ''
export function checkModel(input: { inspection: NoteInspection; lines?: [number, number]; banner?: Banner; shown: number; showOk: boolean; checking: boolean; labels: HumanText }) {
  const { inspection, lines, labels: t } = input
  const visible = (s: string) => [...inspection.evidencePaths].sort((a, b) => b.length - a.length).reduce((v, p) => v.split(p).join(name(p)), s)
  const entries = inspection.entries.filter(e => !lines || e.declaration.line >= lines[0] && e.declaration.line <= lines[1]).sort((a, b) => ['error', 'warning', 'ok'].indexOf(level(a)) - ['error', 'warning', 'ok'].indexOf(level(b)))
  const bad = entries.filter(e => level(e) !== 'ok'), ok = entries.filter(e => level(e) === 'ok')
  const make = (e: ReportEntry) => { const d = e.declaration, title = visible(d.source.replace(/\s*\n\s*/g, ' ')); return { line: d.line, level: level(e), label: `${t.line(d.line)} \u00b7 ${t.kind[d.kind]} \u00b7 ${title.length > 120 ? title.slice(0, 120) + '\u2026' : title}`, title, problems: [...e.diagnostics.map((p): Problem => ({ text: visible([p.effect, p.cause].filter(Boolean).join(' ')), ...(p.position ? { frame: visible(p.position) } : {}) })), ...(e.hints ?? []).map((h): Problem => ({ text: visible(h) }))], facts: e.facts.filter(f => !e.hints?.includes(f)).map(visible) } }
  const all = (input.showOk ? [...bad, ...ok] : bad).map(make)
  return { name: name(inspection.path), path: inspection.path, summary: t.summary(entries.length, bad.length), scope: lines ? t.selectionScope(...lines) : undefined, excluded: inspection.excludedBy ? t.excluded(inspection.excludedBy.slice(0, 80)) : undefined, banner: input.banner ? { text: t[input.banner], again: input.banner !== 'deleted' } : undefined, rows: all.slice(0, input.shown), showMore: all.length > input.shown ? { text: t.showMore(all.length - input.shown), count: all.length - input.shown } : undefined, okFolded: ok.length && !input.showOk ? { text: t.okFolded(ok.length), count: ok.length } : undefined, empty: entries.length ? undefined : lines ? t.noFieldsInSelection : t.noFields, toCheckHeading: bad.length ? t.toCheckHeading : undefined, copyRows: bad.map(make) }
}
export type CheckModel = ReturnType<typeof checkModel>
export function copyText(model: CheckModel) { return model.copyRows.map(r => `- L${r.line} ${r.title} \u2014 ${r.problems.map(p => p.text).join('; ')}`).join('\n') }
export function selectionLines(from: { line: number; ch: number }, to: { line: number; ch: number }): [number, number] { return [from.line + 1, to.line > from.line && to.ch === 0 ? to.line : to.line + 1] }
export function relocateLine(before: string[], now: string[], line: number): number | undefined {
  const raw = before[line - 1]
  if (raw === undefined) return undefined
  if (now[line - 1] === raw) return line
  const previous = before.slice(0, line - 1).filter(s => s.trim()).pop() ?? ''
  const matches = now.map((s, i) => s === raw ? i + 1 : 0).filter(Boolean)
  const contextual = matches.filter(n => (now.slice(0, n - 1).filter(s => s.trim()).pop() ?? '') === previous)
  return matches.length === 1 ? matches[0] : contextual.length === 1 ? contextual[0] : undefined
}
export function bannerFor(event: { kind: 'modify' | 'rename' | 'delete'; path: string; oldPath?: string }, ctx: { notePath: string; evidence: Set<string>; draft?: string; savedText?: string }): Banner | undefined {
  if (event.kind === 'rename') return event.oldPath === ctx.notePath ? 'renamed' : undefined
  if (event.kind === 'delete') return event.path === ctx.notePath ? 'deleted' : undefined
  if (!ctx.evidence.has(event.path)) return undefined
  if (event.path === ctx.notePath) return ctx.draft !== undefined && ctx.savedText === ctx.draft ? undefined : 'changed'
  return 'boundChanged'
}
export async function runCheck<T>(work: () => Promise<T>, request: number, current: () => number, apply: (value: T) => void): Promise<void> { const value = await work(); if (request === current()) apply(value) }

type HelpBlock = { kind: 'line' | 'setting'; text: string } | { kind: 'missing'; text: string; closest: string[] } | { kind: 'example'; text: string; caption?: string; verdict?: string }
export function helpModel(input: { topic: TopicId; name?: string; env: GuideEnvironment; verdicts: Map<Example, ExampleVerdict | undefined>; locale: 'en' | 'ko'; labels: HumanText }) {
  const { env, labels: t, locale } = input
  const state = (v: 'on' | 'older' | 'off') => v === 'on' ? t.envOn : v === 'older' ? t.envOlder : t.envOff
  const environment = [{ name: t.envMetaBind, value: t.envOn }, { name: t.envJavaScript, value: env.settings.enableJs === true ? t.envJsOn : env.settings.enableJs === false ? t.envJsOff : t.envUnknown }, ...([['templater-obsidian', 'Templater'], ['dataview', 'Dataview'], ['js-engine', 'JS Engine']] as const).map(([id, name]) => ({ name, value: state(env.dependencies[id].state) }))]
  const verdicts = new Map([...input.verdicts].map(([e, v]) => [e, v ? t.verdict[v.code] : undefined]))
  const parts = guideParts({ topic: input.topic, name: input.name }, env, verdicts, locale).parts
  const needs = (what: string, dependency: DependencyId | 'js') => {
    const id = dependency === 'js' ? 'js-engine' : dependency
    return t.needsLine(what, DEPENDENCIES[id].name, state(env.dependencies[id].state)) + (dependency === 'js' && env.settings.enableJs !== true ? ` ${t.envJavaScript}: ${env.settings.enableJs === false ? t.envJsOff : t.envUnknown}` : '')
  }
  const settingText = (key: string) => {
    const v = env.settings[key]
    const value = v === undefined || v === 'unknown' ? t.envUnknown : typeof v === 'boolean' ? v ? t.valueOn : t.valueOff : typeof v === 'object' ? v.values.length ? v.values.join(', ') + (v.rest ? `, ${t.valueMore(v.rest)}` : '') : t.valueNone : String(v)
    return `${t.settingLine(t.settingName[key], value)}\n${SETTING_NOTES[key][locale].replace(/\s*\((?:topic|\uC8FC\uC81C)\s[^)]*\)\s*$/, '')}`
  }
  // The guide names topics by id ("Topic inputs", "Other topics: templates, …"); people see the topic buttons' names.
  const topicWords = (s: string) => s.replace(/((?:[Tt]opics?|\uC8FC\uC81C):?\s)([a-z_]+(?:, [a-z_]+)*)/g, (_, lead: string, ids: string) => lead + ids.split(', ').map(id => (TOPICS as readonly string[]).includes(id) ? t.topics[id] : id).join(', '))
  const settingWords = (s: string) => s.replace(new RegExp(`(^|[^A-Za-z0-9_])(${Object.keys(SETTINGS).join('|')})(?=$|[^A-Za-z0-9_])`, 'g'), (_, lead: string, key: string) => `${lead}"${t.settingName[key]}"`)
  const words = (s: string) => settingWords(topicWords(s))
  const blocks: HelpBlock[] = parts.map(p => {
    if (p.kind === 'missing') return { kind: 'missing', text: t.helpNoMatch(p.name), closest: p.closest }
    if (p.kind === 'example') { const v = input.verdicts.get(p.example); return { kind: 'example', text: p.example.text, caption: p.caption, verdict: v ? t.verdict[v.code] + (v.code === 'warning' && v.detail ? `: ${v.detail}` : '') : undefined } }
    if (p.kind === 'setting') return { kind: 'setting', text: settingText(p.key) }
    if (p.kind === 'list' && p.list === 'settings') return { kind: 'setting', text: Object.keys(SETTING_NOTES).map(settingText).join('\n') }
    if (p.kind === 'needs') return { kind: 'line', text: needs(words(p.what[locale]), p.dependency) }
    if (p.kind === 'entry') return { kind: 'line', text: words(`${p.name}: ${p.note}`) }
    if (p.kind === 'related') return { kind: 'line', text: t.relatedInputs(p.names.join(', ')) }
    if (p.kind === 'args') return { kind: 'line', text: words(p.text) }
    if (p.kind === 'line' && p.human) return { kind: 'line', text: p.human === 'helpByName' ? t.helpByName : t.helpCheckOneNote(t.commandCheckNote) }
    if (p.kind === 'action') return { kind: 'line', text: `${p.keys}\n${p.need ? needs(p.name, p.need) : t.needsOnlyMetaBind}` }
    return { kind: 'line', text: p.kind === 'list' ? p.full : words(p.text) }
  })
  return { topics: TOPICS.map(id => ({ id, text: t.topics[id] })), environment, blocks }
}
export type HelpModel = ReturnType<typeof helpModel>
