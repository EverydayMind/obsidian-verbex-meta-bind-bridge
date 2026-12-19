import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { createBridgeRuntime } from '../src/provider/provider'
import { fakeMetaBind, fence, inline, OTHER, PATH, ports } from './fakeMetaBind'

vi.mock('obsidian', async (importOriginal) => ({ ...await importOriginal<typeof import('obsidian')>(), parseYaml: JSON.parse }))

const fixture = new URL('./fixtures/note-fields-golden.json', import.meta.url)
const update = process.env.GOLDEN_UPDATE === '1'
const expected: Record<string, unknown> = update ? {} : JSON.parse(readFileSync(fixture, 'utf8'))
const recorded: Record<string, unknown> = {}
const jsonValue = (value: unknown): unknown => JSON.parse(JSON.stringify(value))
const button = (hidden = true) => fence('meta-bind-button', JSON.stringify({ id: 'go', label: 'Go', style: 'default', hidden, action: { type: 'sleep', ms: 1 } }))
const earlier = [button(), inline('VIEW[{spent}][math:total]'), inline('BUTTON[go]'), inline('VIEW[{total}][text]')].join('\n')
const full = [
  '---', 'done: true', 'progress: 50', 'status: planned', '---',
  inline('INPUT[toggle:done]'), inline('INPUT[slider(minValue(0), maxValue(100)):progress]'),
  inline('INPUT[inlineSelect(option(planned), option(done)):status]'),
  inline('VIEW[{spent} / {budget} * 100][math]'), inline('VIEW[Status: {status}][text]'),
  inline('VIEW[{spent}][math:total]'), button(), inline('BUTTON[go]'),
  fence('meta-bind-js-view', '{spent} as amount\n---\nreturn amount'),
  fence('meta-bind', 'INPUT[select(option(planned), option(done)):status]'),
].join('\n')
const excluded = [inline('INPUT[toggle:done]'), inline('VIEW[{spent}][text]'), inline('VIEW[{spent}][math:total]'),
  inline('BUTTON[go]'), fence('meta-bind', 'INPUT[select(option(a)):status]'), button(), fence('meta-bind-js-view', '---\nreturn 1')].join('\n')
const excludedMore = [
  fence('meta-bind-embed', '[[Beta]]'),
  inline('VIEW[{y}][math:x]'),
  inline('VIEW[{x}][math:y]'),
  fence('meta-bind', 'VIEW[{spent}][math:total]'),
  inline('VIEW[({spent}][math]'),
  inline('INPUT[inlineSelect(option(a)):status]'),
  inline('INPUT[toogle:done]'),
].join('\n')
const pages = Array.from({ length: 90 }, () => inline('INPUT[text:status]')).join('\n')
const makeEvidence = (count: number) => Array.from({ length: count }, (_, i) => inline(`VIEW[{Source ${i}#key}]`)).join('\n')
const loop = [inline('VIEW[{y}][math:x]'), inline('VIEW[{x}][math:y]')].join('\n')
const nested = ['````text', button(), '````', inline('BUTTON[go]')].join('\n')

function provider(saved = '', settings?: 'missing' | 'not_ready', resolveBeta = false) {
  const plugin = fakeMetaBind()
  plugin.settings.enableJs = true
  return createBridgeRuntime(ports({
    readNote: async () => saved,
    frontmatter: () => ({ done: true, progress: 50, status: 'example '.repeat(25), spent: 3200, budget: 5000, x: 1, y: 2 }),
    pluginLoaded: () => ({ version: '0.3.5' }),
    ...(resolveBeta ? { noteExists: (path: string) => path === PATH || path === OTHER || path.startsWith('templates') } : {}),
    ...(settings ? { metaBind: () => ({ state: settings }) } : {}),
  }, plugin), '0.1.0').provider
}

async function capture(saved: string, args: unknown, settings?: 'missing' | 'not_ready', resolveBeta = false) {
  const result = await provider(saved, settings, resolveBeta).callTool('note_fields', args) as Awaited<ReturnType<ReturnType<typeof provider>['callTool']>> & { structuredContent?: unknown }
  return jsonValue({ text: result.content.map((item) => item.text), joinedText: result.content.map((item) => item.text).join(''), isError: result.isError, _meta: result._meta, structuredContent: result.structuredContent })
}

const cases: Record<string, () => Promise<unknown>> = {
  'full-note': () => capture(full, { path: PATH }),
  'saved-from-line': () => capture(earlier, { path: PATH, from_line: 5 }),
  'draft-from-line': () => capture(earlier, { path: PATH, text: earlier, from_line: 5 }),
  'empty-draft': () => capture(full, { path: PATH, text: '' }),
  'draft-hidden-button': () => capture(button(), { path: PATH, text: inline('BUTTON[go]') }),
  'draft-hidden-button-saved-reference': () => capture(inline('BUTTON[go]'), { path: PATH, text: button() }),
  'draft-replaces-hidden-button': () => capture(button(), { path: PATH, text: [button(false), inline('BUTTON[go]')].join('\n') }),
  'excluded-folder': () => capture(excluded, { path: 'templates/Alpha.md' }),
  'excluded-folder-more': () => capture(excludedMore, { path: 'templates/Alpha.md' }, undefined, true),
  'excluded-folder-draft': () => capture('', { path: 'templates/Alpha.md', text: [excluded, excludedMore].join('\n') }, undefined, true),
  'multi-page-1': () => capture(pages, { path: PATH, text: pages }),
  'multi-page-2': async () => {
    const first = await provider(pages).callTool('note_fields', { path: PATH, text: pages })
    const match = /from_line=(\d+)/.exec(first.content[0].text)
    expect(match).not.toBeNull()
    return capture(pages, { path: PATH, text: pages, from_line: Number(match![1]) })
  },
  'dense-line': () => capture('', { path: PATH, text: Array.from({ length: 600 }, () => inline('INPUT[text:status]')).join(' ') }),
  'loop-across-from-line': () => capture(loop, { path: PATH, from_line: 2 }),
  'loop-and-trailing-text': () => capture('', { path: PATH, text: [loop, inline('VIEW[{spent}][math]%')].join('\n') }),
  'evidence-150': () => capture('', { path: PATH, text: makeEvidence(149) }),
  'evidence-151': () => capture('', { path: PATH, text: makeEvidence(150) }),
  'nested-fence': () => capture(nested, { path: PATH }),
  'metabind-missing': () => capture('', { path: PATH }, 'missing'),
  'metabind-not-ready': () => capture('', { path: PATH }, 'not_ready'),
  'bad-args-missing-path': () => capture('', {}),
  'bad-args-from-line-zero': () => capture('', { path: PATH, from_line: 0 }),
  'bad-args-unknown': () => capture('', { path: PATH, extra: true }),
  'bad-args-missing-note': () => capture('', { path: 'Projects/Missing.md' }),
}

describe('note_fields golden', () => {
  it('descriptor', () => {
    const descriptor = provider().describe()
    const actual = jsonValue({ tools: descriptor.tools, digest: createHash('sha256').update(JSON.stringify(descriptor)).digest('hex') })
    if (update) recorded.descriptor = actual
    else expect(actual).toEqual(expected.descriptor)
  })
  for (const [name, run] of Object.entries(cases)) {
    it(name, async () => {
      const actual = await run()
      if (update) recorded[name] = actual
      else expect(actual).toEqual(expected[name])
    })
  }
  afterAll(() => {
    if (update) writeFileSync(fixture, JSON.stringify(recorded, null, 2) + '\n', 'utf8')
    else expect(Object.keys(expected)).toEqual(['descriptor', ...Object.keys(cases)])
  })
})
