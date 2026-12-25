import { actions } from '../metabind/buttonActionKeys'
import { CONTENT, ENTRY_NOTES, SETTING_NOTES, IMAGE_OPTION_QUERY_NOTE, OPTION_QUERY_NEEDS, FILTER_A_TABLE, ONE_CHOICE_INPUTS, type Block, type Example, type TopicId } from './content'
import { ACTION_NEEDS, ARGUMENT_NEEDS, INPUT_FAMILIES, BUTTON_STYLES, DEPENDENCIES, INPUT_ARGUMENTS, INPUT_TYPES, SETTINGS, VIEW_ARGUMENTS, VIEW_TYPES, type Argument, type DependencyId } from './facts'
import type { DisplayList, GuideEnvironment } from './environment'
import { lookup } from './lookup'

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
export type GuidePart = { kind: 'entry'; name: string; note: string; text: string } | { kind: 'action'; name: string; keys: string; need?: DependencyId | 'js'; text: string } | { kind: 'setting'; key: string; text: string } | { kind: 'needs'; what: import('./content').Localized; dependency: DependencyId | 'js'; text: string } | { kind: 'line'; text: string; human?: Extract<Block, {kind: 'text'}>['human'] } | { kind: 'args'; items: { name: string; note: string }[]; text: string } | { kind: 'related'; names: string[]; text: string } | { kind: 'missing'; name: string; closest: string[] } | { kind: 'list'; list: Extract<Block, {kind:'list'}>['list']; full: string; short: string } | { kind: 'example'; example: Example; caption?: string; verdict: string }

export function guideParts(input: {topic: TopicId; name?: string}, env: GuideEnvironment, verdicts: Verdicts, locale: 'en' | 'ko'): { header: string[]; parts: GuidePart[]; omitted: number } {
  const found = lookup(input.topic, input.name)
  const header = [`Meta Bind guide \u2014 Meta Bind${env.metaBindVersion ? ` ${env.metaBindVersion}` : ''} is on. Templater: ${dep(env, 'templater-obsidian', true)}; Dataview: ${dep(env, 'dataview', true)}; JS Engine: ${dep(env, 'js-engine', true)}. Meta Bind JavaScript (enableJs): ${display(env.settings.enableJs)}.`, 'Examples are shown as text in backticks; nothing in this result runs. Each example says whether the installed Meta Bind parser accepted it, or why it could not be checked.']
  if (env.metaBindVersion && !env.metaBindVersion.startsWith('1.5.')) header.push(`This guide was written for Meta Bind 1.5; installed ${env.metaBindVersion} may differ \u2014 the examples were still checked with the installed parser.`)
  let omitted = 0
  const parts: GuidePart[] = []
  const line = (text: string, human?: Extract<Block, {kind: 'text'}>['human']) => parts.push({ kind: 'line', text, ...(human ? { human } : {}) })
  const argumentNeeds = (what: import('./content').Localized) => { const dependency = ARGUMENT_NEEDS.optionQuery.dependency; parts.push({ kind: 'needs', what, dependency, text: `${what[locale]} needs ${DEPENDENCIES[dependency].name} \u2014 ${dep(env, dependency, false)}.` }) }
  const renderExample = (b: Extract<Block, {kind:'example'}>) => {
    const verdict = verdicts.get(b.example)
    if (verdict === undefined) { omitted++; return }
    parts.push({ kind: 'example', example: b.example, caption: b.caption?.[locale], verdict })
  }
  if (found.missing) parts.push({ kind: 'missing', name: found.missing, closest: found.closest ?? [] })
  if (found.entry) {
    const e = found.entry
    if (e.kind === 'setting') parts.push({ kind: 'setting', key: e.name, text: setting(e.name, env, locale) })
    else {
      parts.push({ kind: 'entry', name: e.name, note: ENTRY_NOTES[e.key][locale], text: `${e.kind} ${e.name}: ${ENTRY_NOTES[e.key][locale]}` })
      if (e.kind === 'input') {
        const f = INPUT_TYPES[e.name]; line(`${f.inline ? 'inline' : 'block only'}; stores ${stores(e.name)}; arguments: ${argsFor(e.name)}.`)
        const items = argsFor(e.name).split(', ').map(name => ({ name, note: (name === 'optionQuery' && ['imageSuggester', 'imageListSuggester'].includes(e.name) ? IMAGE_OPTION_QUERY_NOTE : ENTRY_NOTES['arg:' + name])[locale] }))
        parts.push({ kind: 'args', items, text: items.map(({ name, note }) => `- ${name}: ${note}`).join('\n') })
        if ((ARGUMENT_NEEDS.optionQuery.types as readonly string[]).includes(e.name)) argumentNeeds(OPTION_QUERY_NEEDS.input)
        const family = INPUT_FAMILIES.find(group => group.includes(e.name))
        if (ONE_CHOICE_INPUTS.includes(e.name)) line(FILTER_A_TABLE[locale])
        if (family) { const names = family.filter(name => name !== e.name); parts.push({ kind: 'related', names, text: `Related inputs: ${names.join(', ')}.` }) }
      }
      if (e.kind === 'arg' || e.kind === 'viewarg') { const a = (e.kind === 'arg' ? INPUT_ARGUMENTS : VIEW_ARGUMENTS)[e.name]; line(`Applies to: ${a.types?.join(', ') ?? 'all types'}; values: ${forms(a)}.`) }
      if (e.kind === 'arg' && e.name === 'optionQuery') { argumentNeeds(OPTION_QUERY_NEEDS.arg); line(`imageSuggester, imageListSuggester: ${IMAGE_OPTION_QUERY_NOTE[locale]}`) }
      if (e.kind === 'action') { const [required, optional] = actions[e.name]; const need = ACTION_NEEDS[e.name]; const needs = need === 'js' ? `Needs ${DEPENDENCIES['js-engine'].name} \u2014 ${dep(env, 'js-engine', false)}, and Meta Bind JavaScript (enableJs) \u2014 ${display(env.settings.enableJs)}.` : need ? `Needs ${DEPENDENCIES[need].name} \u2014 ${dep(env, need, false)}.` : 'Needs only Meta Bind.'; const keys = `Keys: ${required.join(', ')}${optional.length ? `; optional ${optional.join(', ')}` : ''}.`; parts.push({ kind: 'action', name: e.name, keys, ...(need ? { need } : {}), text: `${keys} ${needs}` }) }
    }
    for (const other of found.also ?? []) line(`Also: ${other.topic}/${other.name}`)
    for (const block of CONTENT[found.topic].blocks) if (block.kind === 'example' && new RegExp(`(^|[^A-Za-z0-9_])${e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9_]|$)`).test(block.example.text)) renderExample(block)
  } else for (const block of CONTENT[found.topic].blocks) {
    if (block.kind === 'text') line(block.text[locale], block.human)
    else if (block.kind === 'example') renderExample(block)
    else if (block.kind === 'setting') parts.push({ kind: 'setting', key: block.key, text: setting(block.key, env, locale) })
    else if (block.kind === 'list') { parts.push({ kind: 'list', list: block.list, full: lists(block.list, env, locale).join('\n'), short: lists(block.list, env, locale, true).join('\n') }) }
    else { const id = block.dependency === 'js' ? 'js-engine' : block.dependency; parts.push({ kind: 'needs', what: block.what, dependency: block.dependency, text: `${block.what[locale]} needs ${DEPENDENCIES[id].name} \u2014 ${dep(env, id, false)}.` }) }
  }
  return { header, parts, omitted }
}

export function renderGuide(input: {topic: TopicId; name?: string}, env: GuideEnvironment, verdicts: Verdicts, locale: 'en' | 'ko'): string {
  const { header, parts, omitted } = guideParts(input, env, verdicts, locale)
  const body = parts.map(part => {
    if (part.kind === 'line' || part.kind === 'args' || part.kind === 'related' || part.kind === 'setting' || part.kind === 'needs' || part.kind === 'entry' || part.kind === 'action') return part.text
    if (part.kind === 'missing') return `No entry named "${part.name}" in ${input.topic}${part.closest.length ? `; closest: ${part.closest.join(', ')}` : ''}.`
    if (part.kind === 'list') return part.full
    const ex = part.example.place === 'inline' ? `\`${part.example.text}\` \u2014 ${part.verdict}` : `\`\`\`${part.example.language}\n${part.example.text}\n\`\`\`\n\u2014 ${part.verdict}`
    return (part.caption ? part.caption + '\n' : '') + ex
  })
  const assemble = () => [...header, '', ...body.filter(Boolean), ...(omitted ? [`${omitted} example(s) omitted: the installed Meta Bind rejected them.`] : [])].join('\n')
  let result = assemble(), reduced = 0
  const listBlocks = parts.map((part, index) => ({ part, index })).filter((item): item is { part: Extract<GuidePart, {kind: 'list'}>; index: number } => item.part.kind === 'list')
  for (const item of listBlocks.sort((a, b) => body[b.index].length - body[a.index].length)) {
    if (result.length <= 6000) break
    body[item.index] = item.part.short; reduced += body[item.index].split('\n').length
    result = assemble()
  }
  if (reduced) result += `\n${reduced} entries listed by name only; call again with name=<entry>.`
  return result
}
