import { createHash } from 'node:crypto'
import { TFile, type App, type PluginManifest } from 'obsidian'
import { describe, expect, it, vi } from 'vitest'
import VerbexMetaBindBridge from '../src/main'
import { buildTools } from '../src/provider/descriptor'
import { hostSupport, metaBindStatus, verbexNeedsUpdate } from '../src/provider/hostSupport'
import {
  AGENT_CAPABILITY_PROVIDER, HOST_ADVERTISEMENT, META_BIND_PLUGIN_ID, META_CODE_BLOCK_LANGUAGES, META_ERROR, META_EVIDENCE_PATHS, type JsonObject,
} from '../src/provider/protocol'
import { REQUIRED_API } from '../src/provider/capabilities'
import { createBridgeRuntime } from '../src/provider/provider'
import { errors, fakeMetaBind, fence, inline, OTHER, PATH, ports } from './fakeMetaBind'

vi.mock('obsidian', async (importOriginal) => ({ ...await importOriginal<typeof import('obsidian')>(), parseYaml: JSON.parse }))

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const run = (text: string, options = ports(), path = PATH) =>
  createBridgeRuntime(options, '0.1.0').provider.callTool('note_fields', { path, text })

describe('host capability and availability', () => {
  it('exposes the own data properties read by Verbex provider discovery', () => {
    const { provider } = createBridgeRuntime(ports(), '0.1.0')
    for (const [name, expected] of Object.entries({
      protocol: 'agentinterop', protocolVersion: 1, describe: expect.any(Function), callTool: expect.any(Function),
    })) {
      const member = Object.getOwnPropertyDescriptor(provider, name)
      expect(member, name).toMatchObject({ value: expected })
      expect(member, name).not.toHaveProperty('get')
      expect(member, name).not.toHaveProperty('set')
    }
  })

  it('detects own data advertisements and reads live Meta Bind state', () => {
    const getter = vi.fn()
    const plugin = fakeMetaBind()
    const verbex = Object.defineProperty({}, HOST_ADVERTISEMENT, { get: getter, configurable: true })
    const plugins: Record<string, unknown> = { verbex }
    const registry = { plugins, enabledPlugins: new Set(['verbex']) }
    const app = { plugins: registry }
    expect(hostSupport(app)).toBe('not_found')
    expect(verbexNeedsUpdate(app)).toBe(true)
    expect(getter).not.toHaveBeenCalled()
    Object.defineProperty(verbex, HOST_ADVERTISEMENT, { value: { protocol: 'agentinterop', contracts: ['host-capabilities-v1'] } })
    expect(hostSupport(app)).toBe('supported')
    expect(verbexNeedsUpdate(app)).toBe(false)
    expect(metaBindStatus(app)).toEqual({ state: 'missing' })
    registry.enabledPlugins.add(META_BIND_PLUGIN_ID)
    expect(metaBindStatus(app)).toEqual({ state: 'not_ready' })
    plugins[META_BIND_PLUGIN_ID] = plugin
    expect(metaBindStatus(app)).toEqual({ state: 'ready', version: '1.5.1', plugin })
  })

  it('keeps the descriptor digest fixed across availability and uses own host members', async () => {
    let host = false
    const plugin = fakeMetaBind()
    const opts = ports({ hostSupported: () => host }, plugin)
    const ready = opts.metaBind()
    const runtime = createBridgeRuntime(opts, '0.1.0')
    const { provider } = runtime
    expect(provider.describe().tools).toEqual([])
    expect(provider.toolAvailability).toBeUndefined()
    expect((buildTools(false)[0]._meta as JsonObject)[META_CODE_BLOCK_LANGUAGES]).toBeUndefined()
    expect((await provider.callTool('note_fields', { path: PATH }))._meta?.[META_ERROR]).toMatchObject({ code: 'HOST_UNSUPPORTED' })
    host = true
    expect(runtime.syncHostMembers()).toBe(true)
    for (const key of ['toolAvailability', 'describeAssets', 'readAsset']) {
      expect(Object.getOwnPropertyDescriptor(provider, key)).toMatchObject({ value: expect.any(Function) })
    }
    const descriptor = provider.describe()
    const tools = descriptor.tools as JsonObject[]
    expect((tools[0]._meta as JsonObject)[META_CODE_BLOCK_LANGUAGES]).toEqual(['meta-bind', 'meta-bind-button', 'meta-bind-js-view', 'meta-bind-embed'])
    expect(provider.toolAvailability?.()).toEqual({ version: 1, unavailable: [] })
    for (const [state, code, reason] of [
      ['missing', 'METABIND_DISABLED', /turned off/], ['not_ready', 'METABIND_NOT_READY', /still starting/],
    ] as const) {
      opts.metaBind = () => ({ state, version: '1.5.1' })
      expect(digest(provider.describe())).toBe(digest(descriptor))
      expect(provider.toolAvailability?.().unavailable).toEqual(['note_fields', 'meta_bind_guide'].map(name => ({ name, reason: expect.stringMatching(reason) })))
      expect((await provider.callTool('note_fields', { path: PATH }))._meta?.[META_ERROR]).toEqual({ code, retryable: state === 'not_ready' })
    }
    opts.metaBind = () => ready
    for (const path of [...Object.values(REQUIRED_API.note_fields), 'settings']) {
      const keys = path.split('.')
      const member = keys.pop()!
      const parent = keys.reduce((object, key) => object[key] as Record<string, unknown>, plugin as Record<string, unknown>)
      const previous = parent[member]
      parent[member] = undefined
      expect(digest(provider.describe())).toBe(digest(descriptor))
      expect(provider.toolAvailability?.().unavailable[0].reason).toContain(path)
      expect((await provider.callTool('note_fields', { path: PATH }))._meta?.[META_ERROR]).toEqual({ code: 'METABIND_API_UNAVAILABLE', retryable: false })
      parent[member] = previous
    }
    opts.locale = () => 'ko'
    opts.metaBind = () => ({ state: 'missing' })
    expect(provider.toolAvailability?.().unavailable[0].reason).toContain('꺼져 있습니다')
    opts.metaBind = () => { throw new Error('startup') }
    expect(() => provider.toolAvailability?.()).not.toThrow()
    host = false
    expect(provider.describe().tools).toEqual([])
    expect(provider.toolAvailability).toBeUndefined()
  })
})

describe('note_fields', () => {
  it('keeps retry examples only for recoverable provider failures and preserves successful results', async () => {
    const normal = createBridgeRuntime(ports(), '0.1.0').provider
    const success = await normal.callTool('note_fields', { path: PATH })
    expect(success.isError).toBeUndefined()
    expect(success.content[0].text).toContain('1 ok, 0 warnings, 0 errors.')
    const unknown = await normal.callTool('other', { path: PATH })
    const unsupported = await createBridgeRuntime(ports({ hostSupported: () => false }), '0.1.0').provider.callTool('note_fields', { path: PATH })
    const disabled = await createBridgeRuntime(ports({ metaBind: () => ({ state: 'missing' }) }), '0.1.0').provider.callTool('note_fields', { path: PATH })
    const plugin = fakeMetaBind()
    Object.assign(plugin.api.mb.viewFieldParser, { fromString: undefined })
    const unavailable = await createBridgeRuntime(ports({}, plugin), '0.1.0').provider.callTool('note_fields', { path: PATH })
    for (const [result, code] of [[unknown, 'UNKNOWN_TOOL'], [unsupported, 'HOST_UNSUPPORTED'], [disabled, 'METABIND_DISABLED'], [unavailable, 'METABIND_API_UNAVAILABLE']] as const) {
      expect(result._meta?.[META_ERROR]).toEqual({ code, retryable: false })
      expect(result.content[0].text).not.toContain('Call note_fields(')
    }
    const pending = await createBridgeRuntime(ports({ metaBind: () => ({ state: 'not_ready' }) }), '0.1.0').provider.callTool('note_fields', { path: PATH })
    const cancelled = await normal.callTool('note_fields', { path: PATH }, { signal: AbortSignal.abort() })
    const internal = await createBridgeRuntime(ports({ readNote: async () => { throw new Error('failure') } }), '0.1.0').provider.callTool('note_fields', { path: PATH })
    await normal.dispose()
    const disposed = await normal.callTool('note_fields', { path: PATH })
    for (const [result, code] of [[pending, 'METABIND_NOT_READY'], [cancelled, 'CANCELLED'], [internal, 'INTERNAL'], [disposed, 'DISPOSED']] as const) {
      expect(result._meta?.[META_ERROR]).toMatchObject({ code })
      expect(result.content[0].text).toContain('Call note_fields(')
    }
  })
  it.each(['note', 'text'])('reports misplaced fields as declaration errors in %s mode', async (mode) => {
    const markdown = [
      '---', 'status: INPUT[inlineSelect(option(진행)):status]', 'example: ' + inline('VIEW[{status}]'), '---',
      inline('meta-bind\nINPUT[select(option(계획), option(진행)):status]'), inline('INPUT[text:status]'),
    ].join('\n')
    const plugin = fakeMetaBind()
    const validateInput = vi.spyOn(plugin.api.mb.inputFieldParser, 'fromStringAndValidate')
    const { provider } = createBridgeRuntime(ports({ readNote: async () => markdown }, plugin), '0.1.0')
    const result = await provider.callTool('note_fields', { path: PATH, text: mode === 'text' ? markdown : undefined })
    const body = result.content[0].text
    expect(result.isError).toBeUndefined()
    expect(body).toContain('1 ok, 0 warnings, 3 errors.')
    expect(body.match(/^L\d+ (?:error|ok) \w+/gm)).toEqual(['L2 error INPUT', 'L3 error VIEW', 'L5 error INPUT', 'L7 ok INPUT'])
    const frontmatterError = '  error: Meta Bind does not render fields inside frontmatter, and this text replaces the property value itself. Keep the property value (for example status: in progress) and put the field in the note body.'
    expect(body.match(/^  error:.*$/gm)).toEqual([
      frontmatterError, frontmatterError,
      '  error: Meta Bind renders an inline field only when the whole code span is the declaration (it must start with INPUT[, VIEW[ or BUTTON[ and end with ]). Remove the other text from the backticks; for a block field use a fenced code block: ```meta-bind on its own line, the declaration, then ```.',
    ])
    expect(validateInput).toHaveBeenCalledExactlyOnceWith('INPUT[text:status]', PATH)
    expect(plugin.forbidden).not.toHaveBeenCalled()
  })

  it('rejects invalid arguments with a corrected call', async () => {
    const { provider } = createBridgeRuntime(ports(), '0.1.0')
    for (const args of [
      null, { path: '../Alpha.md' }, { path: 'Alpha.base' }, { path: 'x'.repeat(513) + '.md' },
      { path: PATH, paths: [PATH] }, { path: PATH, text: 5 }, { path: PATH, text: 'a'.repeat(20_001) },
      { path: PATH, from_line: 0 }, { path: PATH, from_line: 1.5 }, { path: PATH, from_line: '2' },
    ]) {
      const result = await provider.callTool('note_fields', args)
      expect(result._meta?.[META_ERROR]).toEqual({ code: 'INVALID_ARGUMENT', retryable: false })
      expect(result.content[0].text).toContain(`note_fields({"path":"${PATH}"`)
    }
  })

  it('normalizes paths, reads saved text and rejects missing notes with the prescribed wording', async () => {
    const { provider } = createBridgeRuntime(ports(), '0.1.0')
    expect((await provider.callTool('note_fields', { path: ' \\Projects\\Alpha.md ' })).content[0].text)
      .toContain(`"${PATH}": 1 Meta Bind declarations — 1 ok, 0 warnings, 0 errors.`)
    const missing = await provider.callTool('note_fields', { path: 'Absent.md', text: inline('INPUT[toggle:done]') })
    expect(missing._meta?.[META_ERROR]).toEqual({ code: 'NOT_FOUND', retryable: false })
    expect(missing.content[0].text).toBe('Note "Absent.md" was not found. Meta Bind checks bind targets against an existing note. Create the note first (it goes through approval), then call note_fields with path and text.')
  })

  it('offers up to five case-insensitive basename matches with calls and evidence', async () => {
    const paths = ['Z/Alpha.md', 'B/alpha.MD', 'C/Alpha.md', 'A/ALPHA.md', 'D/alpha.md', 'E/Alpha.md', 'A/Alpha.txt', 'Beta.md']
    const findNotesByBasename = vi.fn((name: string) =>
      paths.filter((path) => path.split('/').at(-1)?.toLowerCase() === name + '.md'))
    const readNote = vi.fn(async () => '')
    const { provider } = createBridgeRuntime(ports({ findNotesByBasename, readNote }), '0.1.0')
    const result = await provider.callTool('note_fields', { path: 'Old/AlPhA.MD', text: 'draft', from_line: 3 })
    const candidates = ['A/ALPHA.md', 'B/alpha.MD', 'C/Alpha.md', 'D/alpha.md', 'E/Alpha.md']
    expect(findNotesByBasename).toHaveBeenCalledExactlyOnceWith('alpha')
    expect(readNote).not.toHaveBeenCalled()
    expect(result.isError).toBe(true)
    expect(result._meta).toEqual({
      [META_ERROR]: { code: 'NOT_FOUND', retryable: false },
      [META_EVIDENCE_PATHS]: candidates,
    })
    expect(result.content[0].text.split('\n').slice(1)).toEqual(candidates.map((path) =>
      '- ' + JSON.stringify(path) + ' → note_fields(' + JSON.stringify({ path, text: '<the same text>', from_line: 3 }) + ')'))
    const note = await provider.callTool('note_fields', { path: 'Old/AlPhA.MD', from_line: 1 })
    expect(note.content[0].text).toContain('note_fields({"path":"A/ALPHA.md","from_line":1})')
  })

  it('reports stored values, input constraints, nesting, temporary values, and misspellings', async () => {
    const result = await run([
      inline('INPUT[slider(minValue(0), maxValue(100), stepSize(5)):progress]'),
      inline('INPUT[inlineSelect(option(1), option(2), defaultValue(1)):progress]'),
      inline('INPUT[toggle:done]'), inline('INPUT[text:rows[0].status]'),
      inline('INPUT[text:rows["a.b"].status]'), inline('INPUT[text:["1"].$key]'),
      inline('VIEW[round({spent} / {budget} * 100)][math]') + '%',
      inline('VIEW[{Beta#progress}][math]'), inline('VIEW[{budjet}][math]'),
      inline('INPUT[text:memory^demo]'), inline('INPUT[suggester(optionSource(projects)):progress]'),
    ].join('\n'))
    expect(result.isError).toBeUndefined()
    expect(result._meta?.[META_EVIDENCE_PATHS]).toEqual([PATH, OTHER])
    expect(result.content[0].text).toContain('8 ok, 3 warnings, 0 errors.')
    for (const expected of [
      'shown clamped to 100', 'Allowed options: 1, 2', 'defaultValue 1 (display only)',
      'Meta Bind shows no option selected', 'onValue true, offValue false',
      'rows[0].status in Projects/Alpha.md — stored value: "done"', 'rows["a.b"].status in Projects/Alpha.md',
      '["1"].$key in Projects/Alpha.md', 'Display: 64', 'Display: 60',
      '{budjet} has no value in Projects/Alpha.md (similar property there: budget)',
      'Display: (empty)', 'temporary value, not stored in a note — not shown', 'Options come from "projects"; not listed',
    ]) expect(result.content[0].text).toContain(expected)
  })

  it('counts missing frontmatter and unbalanced math while leaving unsupported math uncomputed', async () => {
    const result = await run([
      inline('VIEW[{budjet}][math]'), inline('VIEW[round({spent} / {budget} * 100][math]'),
      inline('VIEW[2 km to miles][math]'), inline('VIEW[sin(1)][math]'),
      inline('VIEW[{memory^demo}][text]'), inline('VIEW[{empty}][text]'), inline('VIEW[\\[1, 2][math]'),
    ].join('\n'), ports({ frontmatter: () => ({ spent: 3200, budget: 5000, empty: null }) }))
    const body = result.content[0].text
    expect(result.isError).toBeUndefined()
    expect(body).toContain('4 ok, 1 warnings, 2 errors.')
    expect(body).toContain('L1 warning VIEW')
    expect(body).toContain('{budjet} has no value in Projects/Alpha.md (similar property there: budget)')
    expect(body).toContain('L2 error VIEW')
    expect(body).toContain('Meta Bind shows an error for this expression: unbalanced parentheses')
    expect(body).toMatch(/L3 ok VIEW.*\n  View type: math\.\n  Display: not computed:/)
    expect(body).toMatch(/L4 ok VIEW.*\n  View type: math\.\n  Display: not computed:/)
    expect(body).toMatch(/L7 error VIEW.*\n  error: Meta Bind shows an error for this expression: unbalanced parentheses/)
    expect(body).toContain('Fix the lines marked warning or error')
  })

  it('reports ignored arguments, static restrictions and throwing write-target diagnostics', async () => {
    const plugin = fakeMetaBind()
    const blockText = inline('INPUT[select(option(a)):status]')
    const result = await run([inline('INPUT[slider(min(0), max(10)):unbound]'), blockText,
      fence('meta-bind', 'INPUT[progressBar(minValue(100), maxValue(50)):progress]'),
      inline('INPUT[toogle:done]'), inline('VIEW[{spent}][math:Missing#total]'),
    ].join('\n'), ports({}, plugin))
    for (const expected of ['0 ok, 1 warnings, 4 errors', "argument type but received 'min'", 'select is block-only',
      'minValue must be less than maxValue', "Bind target file path 'Missing' not found", 'Fix the lines marked warning or error']) {
      expect(result.content[0].text).toContain(expected)
    }
    plugin.settings.ignoreCodeBlockRestrictions = true
    expect((await run(blockText, ports({}, plugin))).content[0].text).toContain('The text is valid for this note.')
  })

  it('suggests input repairs from declarations and parser data', async () => {
    const text = [
      'INPUT[toogle:done]', 'INPUT[dateTim:time]', 'INPUT[zzzzzz:done]',
      'INPUT[slider(min(0), maxValue(10), step(2))]', 'INPUT[progressBar(max(10))]',
      'INPUT[slider(minValue(0), min(0))]', "INPUT[slider(bad('x, min(0)'))]",
      'INPUT[inlineSelect(todo, done)]', 'INPUT[suggester(todo)]', 'INPUT[inlineSelect(todo, option(done))]',
      'INPUT[select(option(todo))]', 'INPUT[list:list]', 'INPUT[listSuggester(option(todo)):list]',
    ].map(inline).join('\n')
    const body = (await run(text)).content[0].text
    const lines = body.split(/(?=\nL\d+ )/)
    expect(lines[1]).toContain('Did you mean toggle?')
    expect(lines[2]).toContain('Did you mean dateTime?')
    expect(lines[3]).not.toContain('Did you mean')
    const rangeHint = 'Use minValue(…), maxValue(…), stepSize(…)'
    expect(lines[4]).toContain(rangeHint)
    expect(lines[5]).toContain(rangeHint)
    expect(lines[6]).not.toContain(rangeHint)
    expect(lines[7]).not.toContain(rangeHint)
    const optionsHint = 'Write each choice as option(value), for example inlineSelect(option(todo), option(done))'
    expect(lines[8]).toContain(optionsHint)
    expect(lines[9]).toContain(optionsHint)
    expect(lines[10]).not.toContain(optionsHint)
    expect(lines[11]).toContain('or use inlineSelect inline')
    expect(lines[12]).toContain('or use inlineList inline')
    expect(lines[13]).toContain('or use inlineListSuggester inline')
  })

  it.each([
    ["INPUT[inlineSelect('계획', '진행'):status]", 'Write each choice as option(value)'],
    ['INPUT[slider(0, 100):progress]', 'Use minValue(…), maxValue(…), stepSize(…)'],
    ['INPUT[progressBar(0, 100):progress]', 'Use minValue(…), maxValue(…), stepSize(…)'],
    ['INPUT[toggle:a:b]', undefined],
  ])('offers argument repairs for syntax errors in %s without suggesting the same kind', async (source, hint) => {
    const body = (await run(inline(source))).content[0].text
    expect(body).toContain('L1 error INPUT')
    expect(body).toContain('Input type: invalid.')
    expect(body).not.toContain('Did you mean')
    if (hint) expect(body).toContain(hint)
  })

  it('distinguishes thematic breaks in a draft from property lines at the top of a note', async () => {
    const markdown = ['---', '- 상태: ' + inline('INPUT[toggle:done]'), fence('meta-bind', 'INPUT[text:label]'), '---'].join('\n')
    const { provider } = createBridgeRuntime(ports({ readNote: async () => markdown }), '0.1.0')
    const draft = (await provider.callTool('note_fields', { path: PATH, text: markdown })).content[0].text
    expect(draft.match(/^L\d+ ok INPUT/gm)).toEqual(['L2 ok INPUT', 'L3 ok INPUT'])
    expect(draft).toContain('The text is valid for this note.')
    const note = (await provider.callTool('note_fields', { path: PATH })).content[0].text
    expect(note.match(/^L\d+ error INPUT/gm)).toEqual(['L2 error INPUT', 'L4 error INPUT'])
  })

  it('keeps a missing VIEW write target local and inspects the remaining declarations', async () => {
    const plugin = fakeMetaBind()
    const validate = vi.spyOn(plugin.api.mb.viewFieldParser, 'fromStringAndValidate')
    const source = 'VIEW[{a}][math:없는 노트#x]'
    const result = await run([inline(source), inline('INPUT[toggle:done]')].join('\n'), ports({
      frontmatter: () => ({ a: 1, done: true }),
    }, plugin))
    const body = result.content[0].text
    expect(result.isError).toBeUndefined()
    expect(body).toContain('1 ok, 0 warnings, 1 errors.')
    expect(body.match(/^  error:.*$/gm)).toEqual([expect.stringContaining("Bind target file path '없는 노트' not found.")])
    expect(body).toContain('L2 ok INPUT')
    expect(body).not.toContain('writes its result')
    expect(validate.mock.calls).toEqual([[source, PATH], ['VIEW[{a}][math]', PATH]])
    expect(plugin.forbidden).not.toHaveBeenCalled()
  })

  it('reports thrown VIEW messages and recovers additional validation diagnostics from a target-free retry', async () => {
    const plugin = fakeMetaBind()
    const parser = plugin.api.mb.viewFieldParser
    const validate = parser.fromStringAndValidate
    const suffix = "][text(bad('keep: this ) text'))]"
    const original = 'VIEW[{spent}' + suffix.slice(0, -1) + ':Missing#total]'
    const retry = 'VIEW[{spent}' + suffix
    const warning = { errorLevel: 'WARNING', effect: 'Unknown VIEW argument', cause: 'bad' }
    const spy = vi.spyOn(parser, 'fromStringAndValidate').mockImplementation((source, path) => {
      if (source === original) throw new Error('Write destination could not be resolved')
      if (source === 'VIEW[{spent}][math]') throw 'Validation stopped'
      return {
        ...validate(source, path),
        errorCollection: { errors: [warning], otherError: new Error('Template validation failed') },
      }
    })
    const body = (await run([inline(original), inline('VIEW[{spent}][math]')].join('\n'), ports({}, plugin))).content[0].text
    expect(spy.mock.calls).toEqual([[original, PATH], [retry, PATH], ['VIEW[{spent}][math]', PATH]])
    expect(body).toContain('0 ok, 0 warnings, 2 errors.')
    for (const message of ['Write destination could not be resolved', 'Unknown VIEW argument', 'Template validation failed', 'Validation stopped']) {
      expect(body).toContain(message)
    }
  })

  it('rejects an incompatible VIEW error collection even after retrying without the write target', async () => {
    const plugin = fakeMetaBind()
    Object.assign(plugin.api.mb.viewFieldParser, {
      fromStringAndValidate(source: string) {
        if (source.includes(':')) throw new Error('Write target failed')
        return { errorCollection: { errors: null } }
      },
    })
    const result = await run(inline('VIEW[{spent}][math:Missing#total]'), ports({}, plugin))
    expect(result._meta).toEqual({ [META_ERROR]: { code: 'METABIND_API_UNAVAILABLE', retryable: false } })
  })

  it('labels write targets, JS view bindings and embeds without invoking Meta Bind side effects', async () => {
    const plugin = fakeMetaBind()
    plugin.settings.enableJs = true
    const result = await run([
      inline('VIEW[{spent}][math:Beta#total]'), fence('meta-bind-js-view', '{Beta#progress} as extern\nsave to {total}\n---\nwrite()'),
      fence('meta-bind-embed', '[[Beta]]'),
      fence('meta-bind-button', '{"style":"default","label":"B","action":{"type":"updateMetadata","bindTarget":"Beta#progress","evaluate":true,"value":"x+1"}}'),
    ].join('\n'), ports({ pluginLoaded: () => ({ version: '0.3.5' }) }, plugin))
    expect(result.isError).toBeUndefined()
    expect(result._meta?.[META_EVIDENCE_PATHS]).toEqual([PATH, OTHER])
    for (const expected of [
      'This VIEW writes its result to total in Projects/Beta.md whenever a note containing it is shown and the result differs from the stored value',
      'extern → frontmatter progress in Projects/Beta.md', 'Writes its result to total in Projects/Alpha.md',
      'fields inside it bind to the embedding note', 'Tell the user before inserting it.',
    ]) expect(result.content[0].text).toContain(expected)
    expect(plugin.forbidden).not.toHaveBeenCalled()
  })

  it('uses case-sensitive excluded folder prefixes', async () => {
    const opts = ports({ noteExists: () => true })
    expect((await run('', opts, 'templates2/Example.md')).content[0].text.split('\n')[0]).toContain('excluded folders setting')
    expect((await run('', opts, 'Templates/Example.md')).content[0].text).not.toContain('excluded folders setting')
  })

  it('rejects an embed with only a heading and resolves literal percent-encoded note names', async () => {
    const plugin = fakeMetaBind()
    const file = Object.assign(new TFile(), { extension: 'md', path: PATH })
    const verbex = { [HOST_ADVERTISEMENT]: { protocol: 'agentinterop', contracts: ['host-capabilities-v1'] } }
    const getFirstLinkpathDest = vi.fn((name: string) => name === 'Note%201' ? { path: 'Projects/Note%201.md' } : undefined)
    const app = {
      vault: { getAbstractFileByPath: () => file },
      metadataCache: { getFirstLinkpathDest },
      plugins: { plugins: { verbex, [META_BIND_PLUGIN_ID]: plugin }, enabledPlugins: new Set([META_BIND_PLUGIN_ID]) },
      workspace: { on: vi.fn(), onLayoutReady: vi.fn() },
    } as unknown as App
    const manifest = { version: '0.1.0' } as PluginManifest
    const bridge = Object.assign(new VerbexMetaBindBridge(app, manifest), {
      app, manifest, addSettingTab: vi.fn(), registerEvent: vi.fn(),
    })
    await bridge.onload()
    const provider: ReturnType<typeof createBridgeRuntime>['provider'] =
      Object.getOwnPropertyDescriptor(bridge, AGENT_CAPABILITY_PROVIDER)?.value
    const text = [fence('meta-bind-embed', '[[#제목]]'), fence('meta-bind-embed', '[[Note%201#제목]]')].join('\n')
    const result = await provider.callTool('note_fields', { path: PATH, text })
    expect(getFirstLinkpathDest).toHaveBeenCalledExactlyOnceWith('Note%201', PATH)
    expect(result.content[0].text).toContain('L1 error embed')
    expect(result.content[0].text).toContain('Embed target #제목 was not found.')
    expect(result.content[0].text).toContain('L4 ok embed')
    expect(result._meta?.[META_EVIDENCE_PATHS]).toEqual([PATH, 'Projects/Note%201.md'])
    expect(plugin.forbidden).not.toHaveBeenCalled()
  })

  it('keeps missing INPUT and VIEW reference notes in parser diagnostics', async () => {
    const plugin = fakeMetaBind()
    const source = [inline('INPUT[text:Missing#value]'), inline('VIEW[{없는 노트#value}][text]'), inline('INPUT[toggle:done]')].join('\n')
    const result = await run(source, ports({}, plugin))
    expect(result.isError).toBeUndefined()
    expect(result.content[0].text.match(/^L\d+ \w+ \w+/gm)).toEqual(['L1 error INPUT', 'L2 error VIEW', 'L3 ok INPUT'])
    expect(result.content[0].text).toContain("Bind target file path 'Missing' not found.")
    expect(result.content[0].text).toContain("Bind target file path '없는 노트' not found.")
    expect(result._meta?.[META_EVIDENCE_PATHS]).toEqual([PATH])
  })

  it('mirrors the probe syntax error, property access and source-driven JS view parser results', () => {
    const { inputFieldParser, jsViewFieldParser } = fakeMetaBind().api.mb
    for (const source of ['INPUT[date:due', 'INPUT[text:rows.[0].status]', 'INPUT[slider(0, 100):progress]']) {
      expect(inputFieldParser.fromStringAndValidate(source, PATH)).toMatchObject({
        inputFieldType: 'invalid', errorCollection: { errors: [{ errorLevel: 'ERROR', type: 'MB_PARSINOM' }] },
      })
    }
    expect(inputFieldParser.fromStringAndValidate('INPUT[text:rows["k"]]', PATH).bindTarget?.storageProp.path)
      .toEqual([{ type: 'object', prop: 'rows', index: 0 }, { type: 'object', prop: 'k', index: 0 }])
    const js = jsViewFieldParser.fromStringAndValidate('{done} as flag\n{Beta#progress} as count\nsave to {sum}\nhidden\n---\nreturn count', PATH)
    expect(js).toMatchObject({
      bindTargetMappings: [
        { name: 'flag', bindTarget: { storagePath: PATH, storageProp: { path: [{ prop: 'done' }] } } },
        { name: 'count', bindTarget: { storagePath: OTHER, storageProp: { path: [{ prop: 'progress' }] } } },
      ],
      writeToBindTarget: { storagePath: PATH, storageProp: { path: [{ prop: 'sum' }] } },
      hidden: true, code: '\nreturn count', errorCollection: { errors: [] },
    })
    expect(jsViewFieldParser.fromStringAndValidate('---\nreturn 0', PATH)).toEqual({
      bindTargetMappings: [], writeToBindTarget: undefined, hidden: false, code: '\nreturn 0', ...errors(),
    })
  })

  it('refuses over 150 distinct evidence paths without returning note content', async () => {
    const make = (count: number) => Array.from({ length: count }, (_, i) => inline(`VIEW[{Source ${i}#key}]`)).join('\n')
    expect((await run(make(149)))._meta?.[META_EVIDENCE_PATHS]).toHaveLength(150)
    const path = 'Other/Actual.md'
    const limit = await run(make(150), ports({ noteExists: () => true }), path)
    expect(limit._meta).toEqual({ [META_ERROR]: { code: 'SOURCE_LIMIT', retryable: false } })
    expect(limit.content[0].text).toContain('note_fields(' + JSON.stringify({ path, text: '<corrected Markdown>' }) + ')')
    expect(limit.content[0].text).not.toContain('Source 1')
  })

  it('paginates by line without repeating or skipping declarations or validating a clipped draft', async () => {
    const text = Array.from({ length: 90 }, () => inline('INPUT[text:status]')).join('\n')
    const { provider } = createBridgeRuntime(ports({ frontmatter: () => ({ status: 'example '.repeat(25) }) }), '0.1.0')
    const first = (await provider.callTool('note_fields', { path: PATH, text })).content[0].text
    const match = /lines 1–(\d+) \((\d+) of 90\).*from_line=(\d+)/.exec(first)!
    expect(first.length).toBeLessThanOrEqual(10_000)
    expect(first).not.toContain('The text is valid')
    const line = Number(match[3])
    expect(line).toBe(Number(match[1]) + 1)
    expect(first).toContain('note_fields(' + JSON.stringify({ path: PATH, text: '<the same text>', from_line: line }) + ')')
    const seen = [...first.matchAll(/^L(\d+) ok INPUT/gm)].map((match) => Number(match[1]))
    let nextLine = line
    let page = first
    for (let count = 1; nextLine && count < 90; count++) {
      page = (await provider.callTool('note_fields', { path: PATH, text, from_line: nextLine })).content[0].text
      expect(page.split('\n')[1]).toMatch(new RegExp(`^L${nextLine} ok INPUT`))
      expect(page.split('\n')[0]).toBe(first.split('\n')[0])
      expect(page.length).toBeLessThanOrEqual(10_000)
      seen.push(...[...page.matchAll(/^L(\d+) ok INPUT/gm)].map((match) => Number(match[1])))
      nextLine = Number(/from_line=(\d+)/.exec(page)?.[1] ?? 0)
      if (nextLine) expect(page).not.toContain('The text is valid')
    }
    expect(seen).toEqual(Array.from({ length: 90 }, (_, index) => index + 1))
    expect(page).toContain('90 Meta Bind declarations (whole text)')
    expect(page).toContain('The text is valid for this note.')
    expect(page).not.toContain('from_line=')
  })

  it('includes previous warnings and errors in the verdict on a later draft page', async () => {
    const declarations = [inline('VIEW[{missing}][text]'), inline('input[toggle:done]')]
    const text = [...declarations, ...Array.from({ length: 88 }, () => inline('INPUT[text:status]'))].join('\n')
    const { provider } = createBridgeRuntime(ports({ frontmatter: () => ({ status: 'example '.repeat(12) }) }), '0.1.0')
    const first = (await provider.callTool('note_fields', { path: PATH, text })).content[0].text
    expect(first).not.toContain('Fix the lines')
    const fromLine = Number(/from_line=(\d+)/.exec(first)![1])
    const last = (await provider.callTool('note_fields', { path: PATH, text, from_line: fromLine })).content[0].text
    expect(last).toContain('90 Meta Bind declarations (whole text) — 88 ok, 1 warnings, 1 errors.')
    expect(last).toContain('Fix the lines marked warning or error (lines 1, 2)')
    expect(last).not.toMatch(/^L[12] /m)
    expect(last).not.toContain('The text is valid')
    const pastEnd = (await provider.callTool('note_fields', { path: PATH, text, from_line: 100 })).content[0].text
    expect(pastEnd).toContain('Fix the lines marked warning or error (lines 1, 2)')
  })

  it.each([
    inline('VIEW[{spent}][math:total]'),
    fence('meta-bind-js-view', '---\nreturn 1'),
  ])('carries an earlier write or JavaScript declaration into the last draft verdict', async (first) => {
    const text = first + '\n' + inline('INPUT[toggle:done]')
    const plugin = fakeMetaBind()
    plugin.settings.enableJs = true
    const { provider } = createBridgeRuntime(ports({ pluginLoaded: () => ({ version: '0.3.5' }) }, plugin), '0.1.0')
    const body = (await provider.callTool('note_fields', { path: PATH, text, from_line: text.split('\n').length })).content[0].text
    expect(body).not.toMatch(/^L1 /m)
    expect(body).toContain('The text is valid, but it contains a field that changes notes or runs JavaScript when shown.')
  })

  it('keeps same-line declarations on one page and gives a smaller-excerpt call for overlong lines', async () => {
    const declaration = inline('INPUT[text:status]')
    const text = Array.from({ length: 600 }, () => declaration).join(' ')
    const result = (await run(text)).content[0].text
    expect(result.length).toBeLessThanOrEqual(10_000)
    expect(result).toContain('Line 1 is too dense to resume with from_line.')
    expect(result).toContain('<corrected Markdown>')
    expect(result).not.toContain('The text is valid')
  })

  it('finishes a draft when all declaration headings fit but their details exceed the budget', async () => {
    const declaration = inline('INPUT[text:status]')
    const text = Array.from({ length: 100 }, () => declaration).join(' ')
    const result = (await run(text, ports({ frontmatter: () => ({ status: 'example '.repeat(25) }) }))).content[0].text
    expect(result.length).toBeLessThanOrEqual(10_000)
    expect(result.match(/^L1 ok INPUT/gm)).toHaveLength(100)
    expect(result).toContain('Details omitted for this line')
    expect(result.split('\n').at(-1)).toContain('The text is valid for this note.')
  })

  it('compacts consecutive problem lines when the full list exceeds the budget', async () => {
    const text = Array.from({ length: 3_000 }, () => 'VIEW[').join('\n')
    const { provider } = createBridgeRuntime(ports(), '0.1.0')
    const body = (await provider.callTool('note_fields', { path: PATH, text, from_line: 3_001 })).content[0].text
    expect(body.length).toBeLessThanOrEqual(10_000)
    expect(body).toContain('Fix the lines marked warning or error (lines 1–3000)')
  })

  it('keeps text display whitespace and reports Markdown as source', async () => {
    const result = (await run(inline('VIEW[{label}  /  {empty}][text(renderMarkdown)]'),
      ports({ frontmatter: () => ({ label: '[[Beta]]', empty: null }) }))).content[0].text
    expect(result).toContain('Display: [[Beta]]  /  null')
    expect(result).toContain('Meta Bind renders this as Markdown.')
    const plain = (await run(inline('VIEW[**plain**][text(renderMarkdown(false))]'))).content[0].text
    expect(plain).toContain('Display: **plain**')
    expect(plain).not.toContain('Meta Bind renders this as Markdown.')
  })

  it.each([
    ['inputFieldParser', 'fromStringAndValidate', inline('INPUT[text:status]')],
    ['viewFieldParser', 'fromString', inline('VIEW[{spent}]')],
    ['viewFieldParser', 'fromStringAndValidate', inline('VIEW[{spent}]')],
    ['buttonParser', 'fromGroupString', inline('BUTTON[test]')],
    ['buttonParser', 'fromString', fence('meta-bind-button', '{}')],
    ['jsViewFieldParser', 'fromStringAndValidate', fence('meta-bind-js-view', 'code')],
  ] as const)('fails closed if %s.%s changes shape', async (parser, member, text) => {
    const plugin = fakeMetaBind()
    Object.assign(plugin.api.mb[parser], { [member]: () => errors() })
    const result = await run(text, ports({}, plugin))
    expect(result._meta).toEqual({ [META_ERROR]: { code: 'METABIND_API_UNAVAILABLE', retryable: false } })
    expect(result.content[0].text).toContain('This Meta Bind version (1.5.1) returns a different declaration shape; tested with 1.5.x')
    expect(result.content[0].text).not.toContain('Call note_fields(')
  })

  it('checks abort signals before and after a vault read and handles disposal', async () => {
    const controller = new AbortController()
    const readNote = vi.fn(async () => {
      controller.abort()
      return inline('INPUT[text:status]')
    })
    const { provider } = createBridgeRuntime(ports({ readNote }), '0.1.0')
    const call = async (signal: AbortSignal) => (await provider.callTool('note_fields', { path: PATH }, { signal }))._meta?.[META_ERROR]
    expect(await call(AbortSignal.abort())).toEqual({ code: 'CANCELLED', retryable: false })
    expect(readNote).not.toHaveBeenCalled()
    expect(await call(controller.signal)).toEqual({ code: 'CANCELLED', retryable: false })
    expect(readNote).toHaveBeenCalledTimes(1)
    await provider.dispose()
    expect(provider.toolAvailability).toBeUndefined()
    expect(await call(controller.signal)).toEqual({ code: 'DISPOSED', retryable: false })
  })
})

it('announces answer check member changes once without an event loop', async () => {
  const contracts = ['host-capabilities-v1']
  const verbex = { [HOST_ADVERTISEMENT]: { protocol: 'agentinterop', contracts } }
  let listener = () => {}
  const trigger = vi.fn(() => listener())
  const app = {
    vault: { getMarkdownFiles: () => [{ path: PATH }] },
    plugins: { plugins: { verbex }, enabledPlugins: new Set(['verbex']) },
    workspace: { on: vi.fn((_name: string, callback: () => void) => { listener = callback }), onLayoutReady: vi.fn(), trigger },
  } as unknown as App
  const manifest = { version: '0.1.0' } as PluginManifest
  const bridge = Object.assign(new VerbexMetaBindBridge(app, manifest), { app, manifest, addSettingTab: vi.fn(), registerEvent: vi.fn() })
  await bridge.onload()
  const provider = Object.getOwnPropertyDescriptor(bridge, AGENT_CAPABILITY_PROVIDER)?.value
  listener()
  expect(trigger).not.toHaveBeenCalled()
  contracts.push('answer-check-v1')
  listener()
  expect(provider.answerCheck).toBeDefined()
  expect(trigger).toHaveBeenCalledTimes(1)
  listener()
  expect(trigger).toHaveBeenCalledTimes(1)
  contracts.pop()
  listener()
  expect(provider.answerCheck).toBeUndefined()
  expect(trigger).toHaveBeenCalledTimes(2)
})
