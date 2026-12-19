import { describe, expect, it } from 'vitest'
import { CONTENT, TOPICS } from '../src/guide/content'
import { guideArgs } from '../src/guide/args'
import { readGuideEnvironment } from '../src/guide/environment'
import { checkExample } from '../src/guide/examples'
import { renderGuide, type Verdicts } from '../src/guide/render'
import { resolveMetaBind } from '../src/provider/capabilities'
import { createBridgeRuntime } from '../src/provider/provider'
import { checkAnswer } from '../src/metabind/answerCheck'
import { BLOCK_ONLY } from '../src/metabind/parse'
import { INPUT_TYPES, ACTION_NEEDS } from '../src/guide/facts'
import { actions } from '../src/metabind/buttonActionKeys'
import { buildTools } from '../src/provider/descriptor'
import { META_ERROR } from '../src/provider/protocol'
import { fakeMetaBind, ports, PATH } from './fakeMetaBind'

const setup = () => {
  const plugin = fakeMetaBind(() => ({label: 'Mark done', style: 'primary', id: 'mark-done', hidden: true, actions: [{ type: 'updateMetadata', bindTarget: 'status', evaluate: false, value: 'done' }] }))
  Object.assign(plugin.settings, { inputFieldTemplates: [], preferredDateFormat: 'YYYY-MM-DD', firstWeekday: 'Monday', syncInterval: 200, devMode: false, enableSyntaxHighlighting: true, enableEditorRightClickMenu: true })
  const status = () => ({ state: 'ready' as const, version: '1.5.1', plugin })
  const p = ports({}, plugin)
  const resolved = resolveMetaBind(status(), 'meta_bind_guide')
  if (!resolved.ok) throw Error('missing parser')
  const env = readGuideEnvironment(p, resolved)
  const verdicts: Verdicts = new Map()
  for (const topic of Object.values(CONTENT)) for (const b of topic.blocks) if (b.kind === 'example') verdicts.set(b.example, checkExample(b.example, resolved.parser, p, env))
  return { p, status, resolved, env, verdicts }
}
describe('guide', () => {
  it('renders every topic in both languages within the target and passes answer check', () => {
    const { env, verdicts, status } = setup()
    for (const topic of TOPICS) for (const locale of ['en', 'ko'] as const) {
      const result = renderGuide({ topic }, env, verdicts, locale)
      expect(result.length, `${topic} ${locale}`).toBeLessThanOrEqual(4000)
      expect(checkAnswer({ text: result }, status, () => PATH).problems, `${topic} ${locale}`).toEqual([])
    }
  })
  it('validates names and finds entries, aliases and fallback', () => {
    const { env, verdicts } = setup()
    expect(() => guideArgs({topic:'inputs', name:'x'.repeat(65)})).toThrow()
    expect(guideArgs({topic:'inputs', name:' SLIDER '}).name).toBe('SLIDER')
    expect(renderGuide({topic:'inputs',name:'TeXt'}, env, verdicts, 'en')).toContain('Also: views/text')
    expect(renderGuide({topic:'inputs',name:'renderMarkdown'}, env, verdicts, 'en')).toContain('viewarg renderMarkdown:')
    expect(renderGuide({topic:'inputs',name:'slidr'}, env, verdicts, 'en')).toContain('closest: slider')
    expect(renderGuide({topic:'inputs',name:'meta-bind-embed'}, env, verdicts, 'en')).toContain('Input field templates live')
  })
  it('reports environment and checks example forms without running code', () => {
    const { p, resolved, env, verdicts } = setup()
    const ex = { text: 'INPUT[toggle:done]', place: 'inline' as const, check: 'parse' as const }
    expect(checkExample(ex, resolved.parser, p, env)).toBe('checked')
    expect(checkExample(ex, resolved.parser, { ...p, anyNotePath: () => undefined }, env)).toContain('no note')
    expect(checkExample({ ...ex, text: 'INPUT[toggle:Other note#done]', check: 'otherNote' }, resolved.parser, p, env)).toContain('form checked')
    expect(checkExample({ ...ex, text: 'BUTTON[id]', check: 'buttonId' }, resolved.parser, p, env)).toContain('needs a button')
    expect(checkExample({ ...ex, text: 'INPUT[x][:status]', check: 'template', template: 'x' }, resolved.parser, p, env)).toContain('form only')
    expect(checkExample({ text: 'return 1', place: 'block', language: 'meta-bind-js-view', check: 'form' }, resolved.parser, p, env)).toContain('JavaScript turned on')
    expect(checkExample({ ...ex, text: 'INPUT[zzzzzz:done]' }, resolved.parser, p, env)).toBeUndefined()
    const changed = readGuideEnvironment({ pluginLoaded: id => id === 'dataview' ? {version:'0.5.63'} : id === 'js-engine' ? {version:'0.3.5'} : undefined }, { ...resolved, settings: { ...resolved.settings, enableJs: 'bad', excludedFolders: ['one\ntwo', ...Array(11).fill('x'.repeat(90))] } as never })
    expect(changed.dependencies.dataview.state).toBe('older')
    expect(changed.dependencies['js-engine'].state).toBe('on')
    expect(changed.settings.enableJs).toBe('unknown')
    const folders = changed.settings.excludedFolders
    expect(typeof folders).toBe('object')
    if (typeof folders === 'object') { expect(folders.values[0]).toBe('one\\ntwo'); expect(folders.values[1].length).toBe(80); expect(folders.rest).toBe(2) }
    expect(renderGuide({topic:'settings'}, changed, verdicts, 'en')).toContain('one\\ntwo')
    const huge = readGuideEnvironment(p, { ...resolved, settings: { ...resolved.settings, excludedFolders: Array(20).fill('x'.repeat(200)), inputFieldTemplates: Array(20).fill({ name: 'y'.repeat(200) }), buttonTemplates: Array(20).fill({ id: 'z'.repeat(200) }) } as never })
    for (const topic of TOPICS) expect(renderGuide({ topic }, huge, verdicts, 'en').length).toBeLessThanOrEqual(6000)
  })
  it('shares source facts and routes calls', async () => {
    expect([...BLOCK_ONLY].sort()).toEqual(Object.entries(INPUT_TYPES).filter(([, x]) => !x.inline).map(([n]) => n).sort())
    expect(Object.keys(ACTION_NEEDS).sort()).toEqual(Object.keys(actions).sort())
    const {p} = setup()
    const provider = createBridgeRuntime(p, '1').provider
    expect((provider.describe().tools as unknown[]).length).toBe(2)
    expect((await provider.callTool('meta_bind_guide', {topic:'overview'})).isError).not.toBe(true)
    expect((await provider.callTool('meta_bind_guide', {})).isError).toBe(true)
  })
})

describe('guide review regressions', () => {
  it('uses the exact guide descriptor and leaves note_fields first', () => {
    const tools = createBridgeRuntime(setup().p, '1').provider.describe().tools as any[]
    expect(tools.map(t => t.name)).toEqual(['note_fields', 'meta_bind_guide'])
    expect(tools[1].description).toBe(`Call this before answering any question about how Meta Bind itself works, including whether something can be done \u2014 general usage and this vault's Meta Bind setup (version, JavaScript setting, Templater, Dataview, JS Engine) \u2014 instead of answering from memory. To check a specific note or draft, use note_fields; to change a note, use the usual edit tools. Topics: overview, inputs, bind_targets (which property a field reads and writes, other notes, names with spaces, temporary storage), views, buttons, templates (input and button templates, embeds), javascript, settings, troubleshooting (why a field does not appear). Give name to look up one input type, argument, view type, button action or setting, for example {"topic":"inputs","name":"suggester"}. Examples are text; each is marked with whether the installed Meta Bind parser accepted it. Read-only; it does not read notes.`)
  })
  it('reports entry dependencies, aliases and case-sensitive examples', () => {
    const {env, verdicts} = setup()
    const show = (topic: 'inputs' | 'buttons' | 'templates', name: string) => renderGuide({topic, name}, env, verdicts, 'en')
    expect(show('inputs', 'toggle')).toContain('stores true/false unless onValue/offValue are given')
    expect(show('buttons', 'templaterCreateNote')).toContain('Needs Templater \u2014 not on in this vault.')
    expect(show('buttons', 'inlineJS')).toContain('Needs JS Engine \u2014 not on in this vault, and Meta Bind JavaScript (enableJs) \u2014 off.')
    expect(show('buttons', 'input')).not.toContain('INPUT[')
    expect(show('buttons', 'meta-bind')).toContain('Input types.')
    expect(show('inputs', 'meta-bind-button')).toContain('A button is')
    expect(show('inputs', 'meta-bind-js-view')).toContain('JS view')
    expect(show('inputs', 'meta-bind-embed')).toContain('Input field templates live')
    expect(show('inputs', 'templates')).toContain('Input field templates live')
    expect(show('templates', 'input templates')).toContain('No entry named "input templates" in templates')
    const korean = show('templates', '\uc785\ub825 \ud544\ub4dc \ud15c\ud50c\ub9bf')
    expect(korean.split('\n')[3]).toBe('No entry named "\uc785\ub825 \ud544\ub4dc \ud15c\ud50c\ub9bf" in templates.')
    expect(korean).toContain('Input field templates live')
    expect(show('templates', 'input templates').split('\n')[3]).toMatch(/^No entry named "input templates" in templates/)
    expect(guideArgs({topic:'inputs', name:'x'.repeat(64)}).name).toHaveLength(64)
  })
  it('checks warning, form and block-only examples with vault settings', () => {
    const {p, resolved, env, verdicts} = setup()
    const ex = { text: 'INPUT[toggle(bogus):done]', place: 'inline' as const, check: 'parse' as const }
    const warning = checkExample(ex, resolved.parser, p, env)!
    expect(warning).toMatch(/^accepted with a warning:/)
    expect(warning).not.toContain(PATH)
    expect(checkExample({...ex, text:'INPUT[select:done]'}, resolved.parser, p, env)).toBeUndefined()
    expect(checkExample({...ex, text:'INPUT[select:done]', place:'block'}, resolved.parser, p, env)).toBe('checked')
    expect(checkExample({text:'[[Field set]]', place:'block', language:'meta-bind-embed', check:'form'}, resolved.parser, p, env)).toBe('form only \u2014 the link must name an existing note')
    const js = {text:'return 1', place:'block' as const, language:'meta-bind-js-view' as const, check:'form' as const}
    expect(checkExample(js, resolved.parser, p, env)).toContain('JavaScript turned on')
    expect(checkExample(js, resolved.parser, p, {...env, settings:{...env.settings, enableJs:true}})).toBe('code is not run')
    const first = CONTENT.inputs.blocks.find(b => b.kind === 'example')!
    if (first.kind === 'example') { const copy = new Map(verdicts); copy.set(first.example, undefined); expect(renderGuide({topic:'inputs'}, env, copy, 'en')).toContain('1 example(s) omitted') }
  })
  it('renders version, dependency and individual setting states', () => {
    const {p, resolved, verdicts} = setup()
    const env = readGuideEnvironment({pluginLoaded: id => id === 'dataview' ? {version:'0.1.0'} : id === 'js-engine' ? {version:'0.3.5'} : undefined}, {...resolved, version:'2.0.0', settings:{...resolved.settings, enableJs:'bad', devMode:undefined, excludedFolders:['a\nb', 'x'.repeat(81), ...Array.from({length:9}, (_,i) => `folder${i}`)]} as never})
    const result = renderGuide({topic:'settings'}, env, verdicts, 'en')
    expect(result).toContain('installed 2.0.0 may differ')
    expect(result).toContain('Dataview: on, but older')
    expect(result).toContain('JS Engine: on (0.3.5)')
    expect(result).toContain('enableJs: unknown')
    expect(result).toContain('devMode: unknown')
    expect(result).toContain('and 1 more')
    expect(result).toContain('a\\nb')
    expect(result).toContain('x'.repeat(79) + '\u2026')
    const unknown = readGuideEnvironment(p, {...resolved, version:undefined})
    expect(renderGuide({topic:'overview'}, unknown, verdicts, 'en')).toContain('Meta Bind is on.')
    expect(renderGuide({topic:'overview'}, unknown, verdicts, 'en')).not.toContain('may differ')
  })
  it('returns guide-specific failures and empty evidence', async () => {
    const {p} = setup()
    const provider = createBridgeRuntime(p, '1').provider
    expect((await provider.callTool('unknown', {})).content[0].text).toContain('note_fields and meta_bind_guide')
    expect((await provider.callTool('meta_bind_guide', {topic:'overview'}))._meta?.['dev.agentinterop/evidencePaths']).toEqual([])
    const broken = createBridgeRuntime({...p, pluginLoaded: () => { throw Error('oops') }}, '1').provider
    expect((await broken.callTool('meta_bind_guide', {topic:'overview'})).content[0].text).toBe('The bridge could not build the guide. Call meta_bind_guide again.')
    const controller = new AbortController(); controller.abort()
    expect((await provider.callTool('meta_bind_guide', {topic:'overview'}, {signal:controller.signal})).content[0].text).toContain('cancelled')
  })
})

describe('guide coverage', () => {
  it('checks a template example once the template exists', () => {
    const { p, resolved, env } = setup()
    const example = { text: 'INPUT[status-select][:status]', place: 'inline' as const, check: 'template' as const, template: 'status-select' }
    expect(checkExample(example, resolved.parser, p, env)).toBe('form only \u2014 works once a template named status-select exists')
    Object.assign(resolved.settings, { inputFieldTemplates: [{ name: 'status-select', declaration: 'INPUT[inlineSelect(option(a), option(b))]' }] })
    const withTemplate = readGuideEnvironment(p, resolved)
    expect(checkExample(example, resolved.parser, p, withTemplate)).toBe('checked')
  })
  it('names the guide, not note_fields, when Meta Bind is not usable or the call stops', async () => {
    const call = (overrides: Parameters<typeof ports>[0], signal?: AbortSignal, plugin?: ReturnType<typeof fakeMetaBind>) =>
      createBridgeRuntime(ports(overrides, plugin), '0.1.0').provider.callTool('meta_bind_guide', { topic: 'inputs' }, signal ? { signal } : undefined)
    const disabled = await call({ metaBind: () => ({ state: 'missing' }) })
    expect(disabled.content[0].text).toBe('Enable Meta Bind in Settings \u2192 Community plugins.')
    expect(disabled._meta?.[META_ERROR]).toEqual({ code: 'METABIND_DISABLED', retryable: false })
    const pending = await call({ metaBind: () => ({ state: 'not_ready' }) })
    expect(pending.content[0].text).toBe('Wait a few seconds for Meta Bind to finish starting. Then call meta_bind_guide again.')
    expect(pending._meta?.[META_ERROR]).toEqual({ code: 'METABIND_NOT_READY', retryable: true })
    const plugin = fakeMetaBind()
    Object.assign(plugin.api.mb.viewFieldParser, { fromString: undefined })
    expect((await call({}, undefined, plugin))._meta?.[META_ERROR]).toEqual({ code: 'METABIND_API_UNAVAILABLE', retryable: false })
    expect((await call({}, AbortSignal.abort())).content[0].text).toBe('The call was cancelled. Then call meta_bind_guide again.')
    const runtime = createBridgeRuntime(ports(), '0.1.0')
    runtime.dispose()
    expect((await runtime.provider.callTool('meta_bind_guide', { topic: 'inputs' })).content[0].text).toBe('Verbex Meta Bind Bridge is shutting down. Wait for it to load again. Then call meta_bind_guide again.')
    for (const result of [disabled, pending]) expect(result.content[0].text).not.toContain('note_fields')
  })
  it('describes the guide with read-only metadata in every host mode', () => {
    for (const [advertises, hint] of [[false, false], [true, false], [true, true]] as const) {
      const [noteFields, guide] = buildTools(advertises, hint) as Array<{ name: string; _meta: Record<string, unknown>; inputSchema: Record<string, unknown> }>
      expect(guide.name).toBe('meta_bind_guide')
      expect(guide._meta).toEqual({
        'dev.agentinterop/effect': 'read', 'dev.agentinterop/group': 'core',
        'dev.agentinterop/keywords': noteFields._meta['dev.agentinterop/keywords'], 'dev.agentinterop/maxResultChars': 6000,
      })
      expect(guide.inputSchema).toEqual({ type: 'object', additionalProperties: false, required: ['topic'], properties: {
        topic: { type: 'string', enum: [...TOPICS] },
        name: { type: 'string', maxLength: 64, minLength: 1, description: 'One input type, argument, button action or setting name, for example slider, optionQuery, updateMetadata, excludedFolders.' },
      } })
    }
  })
  it('renders the same examples in both languages', () => {
    const { env, verdicts } = setup()
    const examples = (text: string) => text.split('\n').filter(line => /(?:^|` )\u2014 (?:checked|accepted with a warning|form only|form checked|code is not run|needs a button|not checked)/.test(line))
    let total = 0
    for (const topic of TOPICS) {
      const en = renderGuide({ topic }, env, verdicts, 'en'), ko = renderGuide({ topic }, env, verdicts, 'ko')
      total += examples(en).length
      expect(examples(ko), topic).toEqual(examples(en))
      expect(en.split('\n').slice(0, 2), topic).toEqual(ko.split('\n').slice(0, 2))
    }
    expect(total).toBeGreaterThan(20)
    for (const topic of TOPICS) for (const block of CONTENT[topic].blocks) if (block.kind === 'text') {
      expect(block.text.en.trim(), topic).not.toBe('')
      expect(block.text.ko.trim(), topic).not.toBe('')
    }
  })
  it('states each dependency in the header', () => {
    const { resolved, verdicts } = setup()
    const versions: Record<string, string> = { 'templater-obsidian': '2.2.3', dataview: '0.5.67', 'js-engine': '0.3.1' }
    const env = readGuideEnvironment({ pluginLoaded: id => versions[id] ? { version: versions[id] } : undefined }, { ...resolved, settings: { ...resolved.settings, enableJs: true } as never })
    const header = renderGuide({ topic: 'overview' }, env, verdicts, 'en').split('\n')[0]
    expect(header).toBe('Meta Bind guide \u2014 Meta Bind 1.5.1 is on. Templater: on (2.2.3); Dataview: on (0.5.67); JS Engine: on, but older than Meta Bind needs (0.3.5). Meta Bind JavaScript (enableJs): on.')
    const none = readGuideEnvironment({ pluginLoaded: () => undefined }, resolved)
    expect(renderGuide({ topic: 'overview' }, none, verdicts, 'en').split('\n')[0]).toBe('Meta Bind guide \u2014 Meta Bind 1.5.1 is on. Templater: not on (not installed or turned off); Dataview: not on (not installed or turned off); JS Engine: not on (not installed or turned off). Meta Bind JavaScript (enableJs): off.')
  })
})
