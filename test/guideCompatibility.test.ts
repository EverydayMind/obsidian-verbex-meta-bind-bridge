import { actions } from '../src/metabind/buttonActionKeys'
import { CONTENT, ENTRY_NOTES, SETTING_NOTES, type Block, type Example, type TopicId } from '../src/guide/content'
import { ACTION_NEEDS, BUTTON_STYLES, DEPENDENCIES, INPUT_ARGUMENTS, INPUT_TYPES, SETTINGS, VIEW_ARGUMENTS, VIEW_TYPES, type Argument, type DependencyId } from '../src/guide/facts'
import type { DisplayList, GuideEnvironment } from '../src/guide/environment'
import { lookup } from '../src/guide/lookup'

export type Verdicts = Map<Example, string | undefined>
const forms = (a: Argument) => a.forms.map(f => f.map(v => v.allowed?.join('|') ?? v.name).join(', ') || 'no value').join(' / ')
const stores = (name: string) => name === 'toggle' ? 'true/false unless onValue/offValue are given' : INPUT_TYPES[name].stores
const argsFor = (name: string) => Object.entries(INPUT_ARGUMENTS).filter(([, a]) => !a.types || a.types.includes(name)).map(([n]) => n).join(', ')
function display(value: GuideEnvironment['settings'][string]): string {
  if (typeof value === 'object') return value.values.length ? value.values.join(', ') + (value.rest ? `, and ${value.rest} more` : '') : 'none'
  return typeof value === 'boolean' ? value ? 'on' : 'off' : String(value ?? 'unknown')
}
function state(key: string, value: DisplayList): string {
  const item = key === 'inputFieldTemplates' ? 'input field templates' : key === 'buttonTemplates' ? 'button templates' : 'excluded folders'
  return value.values.length ? `This vault has ${value.all.length} ${value.all.length === 1 ? item.slice(0, -1) : item}: ${display(value)}.` : `This vault has no ${item} yet.`
}
function setting(key: string, env: GuideEnvironment, locale: 'en' | 'ko'): string {
  const value = env.settings[key]
  return `${key}: ${display(value)} \u2014 ${SETTING_NOTES[key][locale]}.` + (typeof value === 'object' ? `\n${state(key, value)}` : '')
}
function lists(kind: Extract<Block, {kind:'list'}>['list'], env: GuideEnvironment, locale: 'en' | 'ko', short = false): string[] {
  const lines: Record<string, () => string[]> = {
    inputTypes: () => Object.entries(INPUT_TYPES).map(([n, x]) => `- ${n}` + (short ? '' : ` (${x.inline ? 'inline' : 'block only'}): ${stores(n)}; ${argsFor(n)}`)),
    inputArguments: () => Object.entries(INPUT_ARGUMENTS).map(([n, x]) => `- ${n}` + (short ? '' : `: ${forms(x)}${x.repeatable ? '; repeatable' : ''}`)),
    viewTypes: () => VIEW_TYPES.map(n => `- ${n}` + (short ? '' : `: ${ENTRY_NOTES['view:' + n][locale]}`)),
    viewArguments: () => Object.entries(VIEW_ARGUMENTS).map(([n, x]) => `- ${n}` + (short ? '' : `: ${forms(x)}`)),
    buttonActions: () => Object.entries(actions).map(([n, [required, optional]]) => `- ${n}` + (short ? '' : `: ${required.join(', ')}${optional.length ? `; optional ${optional.join(', ')}` : ''}`)),
    buttonStyles: () => BUTTON_STYLES.map(n => `- ${n}`),
    settings: () => Object.keys(SETTINGS).map(n => short ? `- ${n}` : setting(n, env, locale)),
  }
  return lines[kind]()
}
function dep(env: GuideEnvironment, id: DependencyId, header: boolean): string {
  const x = env.dependencies[id]
  return x.state === 'off' ? header ? 'not on (not installed or turned off)' : 'not on in this vault' : x.state === 'older' ? `on, but older than Meta Bind needs (${x.minimum})` : `on (${x.version ?? 'unknown'})`
}
function legacyRenderGuide(input: {topic: TopicId; name?: string}, env: GuideEnvironment, verdicts: Verdicts, locale: 'en' | 'ko'): string {
  const found = lookup(input.topic, input.name)
  const header = [`Meta Bind guide \u2014 Meta Bind${env.metaBindVersion ? ` ${env.metaBindVersion}` : ''} is on. Templater: ${dep(env, 'templater-obsidian', true)}; Dataview: ${dep(env, 'dataview', true)}; JS Engine: ${dep(env, 'js-engine', true)}. Meta Bind JavaScript (enableJs): ${display(env.settings.enableJs)}.`, 'Examples are shown as text in backticks; nothing in this result runs. Each example says whether the installed Meta Bind parser accepted it, or why it could not be checked.']
  if (env.metaBindVersion && !env.metaBindVersion.startsWith('1.5.')) header.push(`This guide was written for Meta Bind 1.5; installed ${env.metaBindVersion} may differ \u2014 the examples were still checked with the installed parser.`)
  let omitted = 0
  const renderExample = (b: Extract<Block, {kind:'example'}>) => {
    const verdict = verdicts.get(b.example)
    if (verdict === undefined) { omitted++; return '' }
    const ex = b.example.place === 'inline' ? `\`${b.example.text}\` \u2014 ${verdict}` : `\`\`\`${b.example.language}\n${b.example.text}\n\`\`\`\n\u2014 ${verdict}`
    return (b.caption ? b.caption[locale] + '\n' : '') + ex
  }
  const listBlocks: { index: number; kind: Extract<Block, {kind:'list'}>['list'] }[] = []
  const body: string[] = []
  if (found.missing) body.push(`No entry named "${found.missing}" in ${input.topic}${found.closest?.length ? `; closest: ${found.closest.join(', ')}` : ''}.`)
  if (found.entry) {
    const e = found.entry
    if (e.kind === 'setting') body.push(setting(e.name, env, locale))
    else {
      body.push(`${e.kind} ${e.name}: ${ENTRY_NOTES[e.key][locale]}`)
      if (e.kind === 'input') { const f = INPUT_TYPES[e.name]; body.push(`${f.inline ? 'inline' : 'block only'}; stores ${stores(e.name)}; arguments: ${argsFor(e.name)}.`) }
      if (e.kind === 'arg' || e.kind === 'viewarg') { const a = (e.kind === 'arg' ? INPUT_ARGUMENTS : VIEW_ARGUMENTS)[e.name]; body.push(`Applies to: ${a.types?.join(', ') ?? 'all types'}; values: ${forms(a)}.`) }
      if (e.kind === 'action') { const [required, optional] = actions[e.name]; const need = ACTION_NEEDS[e.name]; const needs = need === 'js' ? `Needs ${DEPENDENCIES['js-engine'].name} \u2014 ${dep(env, 'js-engine', false)}, and Meta Bind JavaScript (enableJs) \u2014 ${display(env.settings.enableJs)}.` : need ? `Needs ${DEPENDENCIES[need].name} \u2014 ${dep(env, need, false)}.` : 'Needs only Meta Bind.'; body.push(`Keys: ${required.join(', ')}${optional.length ? `; optional ${optional.join(', ')}` : ''}. ${needs}`) }
    }
    for (const other of found.also ?? []) body.push(`Also: ${other.topic}/${other.name}`)
    for (const block of CONTENT[found.topic].blocks) if (block.kind === 'example' && new RegExp(`(^|[^A-Za-z0-9_])${e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9_]|$)`).test(block.example.text)) body.push(renderExample(block))
  } else for (const block of CONTENT[found.topic].blocks) {
    if (block.kind === 'text') body.push(block.text[locale])
    else if (block.kind === 'example') body.push(renderExample(block))
    else if (block.kind === 'setting') body.push(setting(block.key, env, locale))
    else if (block.kind === 'list') { listBlocks.push({ index: body.length, kind: block.list }); body.push(lists(block.list, env, locale).join('\n')) }
    else { const id = block.dependency === 'js' ? 'js-engine' : block.dependency; body.push(`${block.what[locale]} needs ${DEPENDENCIES[id].name} \u2014 ${dep(env, id, false)}.`) }
  }
  const assemble = () => [...header, '', ...body.filter(Boolean), ...(omitted ? [`${omitted} example(s) omitted: the installed Meta Bind rejected them.`] : [])].join('\n')
  let result = assemble(), reduced = 0
  for (const item of listBlocks.sort((a, b) => body[b.index].length - body[a.index].length)) {
    if (result.length <= 6000) break
    body[item.index] = lists(item.kind, env, locale, true).join('\n'); reduced += body[item.index].split('\n').length
    result = assemble()
  }
  if (reduced) result += `\n${reduced} entries listed by name only; call again with name=<entry>.`
  return result
}


import { describe, expect, it } from 'vitest'
import { TOPICS, IMAGE_OPTION_QUERY_NOTE, OPTION_QUERY_NEEDS, FILTER_A_TABLE, ONE_CHOICE_INPUTS } from '../src/guide/content'
import { ARGUMENT_NEEDS, INPUT_FAMILIES } from '../src/guide/facts'
import { ENTRIES } from '../src/guide/lookup'
import { renderGuide } from '../src/guide/render'
import { checkExample } from '../src/guide/examples'
import { readGuideEnvironment } from '../src/guide/environment'
import { resolveMetaBind } from '../src/provider/capabilities'
import { fakeMetaBind, ports } from './fakeMetaBind'

describe('guide rendering compatibility', () => {
  it('matches the original renderer for topics, entries, aliases and unknown names', () => {
    const plugin = fakeMetaBind(() => ({ label: 'Mark done', style: 'primary', id: 'mark-done', hidden: true, actions: [{ type: 'updateMetadata', bindTarget: 'status', evaluate: false, value: 'done' }] }))
    const p = ports({}, plugin)
    const resolved = resolveMetaBind({ state: 'ready', version: '1.5.1', plugin }, 'meta_bind_guide')
    if (!resolved.ok) throw Error('missing parser')
    const env = readGuideEnvironment(p, resolved)
    const verdicts: Verdicts = new Map()
    for (const topic of Object.values(CONTENT)) for (const block of topic.blocks) if (block.kind === 'example') verdicts.set(block.example, checkExample(block.example, resolved.parser, p, env))
    const names = [undefined, ...ENTRIES.map(e => e.name), ...TOPICS, 'meta-bind', 'meta-bind-button', 'meta-bind-js-view', 'meta-bind-embed', 'not-a-real-entry']
    for (const topic of TOPICS) for (const locale of ['en', 'ko'] as const) for (const name of names) {
      let actual = renderGuide({ topic, name }, env, verdicts, locale)
      const entry = lookup(topic, name).entry
      const added: string[] = []
      if (entry?.kind === 'input') {
        const args = Object.entries(INPUT_ARGUMENTS).filter(([, a]) => !a.types || a.types.includes(entry.name)).map(([n]) => n)
        added.push(...args.map(n => `- ${n}: ${(n === 'optionQuery' && ['imageSuggester', 'imageListSuggester'].includes(entry.name) ? IMAGE_OPTION_QUERY_NOTE : ENTRY_NOTES['arg:' + n])[locale]}`))
        if ((ARGUMENT_NEEDS.optionQuery.types as readonly string[]).includes(entry.name)) added.push(`${OPTION_QUERY_NEEDS.input[locale]} needs Dataview \u2014 ${dep(env, 'dataview', false)}.`)
        if (ONE_CHOICE_INPUTS.includes(entry.name)) added.push(FILTER_A_TABLE[locale])
        const family = INPUT_FAMILIES.find(f => f.includes(entry.name))
        if (family) added.push(`Related inputs: ${family.filter(n => n !== entry.name).join(', ')}.`)
      } else if (entry?.kind === 'arg' && entry.name === 'optionQuery') {
        added.push(`${OPTION_QUERY_NEEDS.arg[locale]} needs Dataview \u2014 ${dep(env, 'dataview', false)}.`, `imageSuggester, imageListSuggester: ${IMAGE_OPTION_QUERY_NOTE[locale]}`)
      }
      if (added.length) {
        const lines = actual.split('\n')
        const anchor = lines.findIndex(line => entry?.kind === 'input' ? /^(inline|block only); stores /.test(line) : line.startsWith('Applies to:'))
        expect(anchor, `${topic}/${locale}/${name}`).toBeGreaterThanOrEqual(0)
        expect(lines.slice(anchor + 1, anchor + 1 + added.length)).toEqual(added)
        lines.splice(anchor + 1, added.length)
        actual = lines.join('\n')
      }
      expect(actual, `${topic}/${locale}/${name}`).toBe(legacyRenderGuide({ topic, name }, env, verdicts, locale))
    }
  })
})
