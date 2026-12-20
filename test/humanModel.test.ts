import { describe, expect, it } from 'vitest'
import { bannerFor, checkModel, copyText, relocateLine, selectionLines } from '../src/human/model'
import { TEXT } from '../src/human/text'
import type { NoteInspection } from '../src/metabind/noteFields'

const entry = (line: number, level: 'error' | 'warning' | 'ok' = 'ok', source = 'INPUT[text:x]') => ({ declaration: { line, kind: 'INPUT', source }, diagnostics: level === 'ok' ? [] : [{ level, effect: 'See Folder/Other.md' }], facts: ['Folder/Other.md'] })
const inspection = (entries: ReturnType<typeof entry>[]) => ({ path: 'Folder/Note.md', entries, evidencePaths: ['Folder/Note.md', 'Folder/Other.md'] } as unknown as NoteInspection)
const model = (entries: ReturnType<typeof entry>[], extra = {}) => checkModel({ inspection: inspection(entries), shown: 100, showOk: false, checking: false, labels: TEXT.en, ...extra })

describe('check model', () => {
  it('orders problems and folds good fields', () => {
    const m = model([entry(1), entry(2, 'warning'), entry(3, 'error')])
    expect(m.summary).toBe(TEXT.en.summary(3, 2))
    expect(m.rows.map(r => r.line)).toEqual([3, 2])
    expect(m.okFolded?.count).toBe(1)
    expect(model([entry(1)], { showOk: true }).rows).toHaveLength(1)
  })
  it('pages 250 rows', () => {
    const entries = Array.from({ length: 250 }, (_, i) => entry(i + 1, 'error'))
    expect(model(entries).showMore).toEqual({ text: 'Show more (150 left)', count: 150 })
    expect(model(entries, { shown: 200 }).showMore?.count).toBe(50)
  })
  it('shows scope, exclusion, empty messages and banners', () => {
    expect(model([], { lines: [2, 3] }).empty).toBe(TEXT.en.noFieldsInSelection)
    expect(model([]).empty).toBe(TEXT.en.noFields)
    expect(checkModel({ inspection: { ...inspection([]), excludedBy: 'folder' }, shown: 100, showOk: false, checking: false, labels: TEXT.en }).excluded).toBe(TEXT.en.excluded('folder'))
    for (const banner of ['changed', 'renamed', 'deleted', 'boundChanged'] as const) expect(model([], { banner }).banner).toEqual({ text: TEXT.en[banner], again: banner !== 'deleted' })
  })
  it('clips labels and replaces paths in problems and facts', () => {
    const m = model([entry(1, 'error', 'x'.repeat(121))])
    expect(m.rows[0].title).toBe('x'.repeat(121))
    expect(m.rows[0].label).toContain('x'.repeat(120) + '\u2026')
    expect(m.rows[0].problems).toEqual([{ text: 'See Other' }])
    expect(m.rows[0].facts).toEqual(['Other'])
  })
  it('copies only problem rows', () => {
    expect(copyText(model([entry(1, 'error'), entry(2, 'warning'), entry(3)]))).toBe('- L1 INPUT[text:x] \u2014 See Other\n- L2 INPUT[text:x] \u2014 See Other')
  })
})
describe('selection and changes', () => {
  it('converts selection positions', () => { expect(selectionLines({ line: 1, ch: 2 }, { line: 4, ch: 0 })).toEqual([2, 4]); expect(selectionLines({ line: 0, ch: 0 }, { line: 0, ch: 2 })).toEqual([1, 1]) })
  it('relocates with context and rejects ambiguity or deletion', () => {
    expect(relocateLine(['a', 'b'], ['a', 'b'], 2)).toBe(2)
    expect(relocateLine(['a', 'b'], ['x', 'a', 'b'], 2)).toBe(3)
    expect(relocateLine(['a', 'b'], ['b', 'a', 'b'], 2)).toBe(3)
    expect(relocateLine(['a', 'b'], ['b', 'x', 'b'], 2)).toBeUndefined()
    expect(relocateLine(['a', 'b'], ['a'], 2)).toBeUndefined()
  })
  it('identifies relevant events and ignores saved draft echoes', () => {
    const ctx = { notePath: 'a', evidence: new Set(['a', 'b']) }
    expect(bannerFor({ kind: 'modify', path: 'a' }, ctx)).toBe('changed')
    expect(bannerFor({ kind: 'modify', path: 'b' }, ctx)).toBe('boundChanged')
    expect(bannerFor({ kind: 'rename', path: 'c', oldPath: 'a' }, ctx)).toBe('renamed')
    expect(bannerFor({ kind: 'delete', path: 'a' }, ctx)).toBe('deleted')
    expect(bannerFor({ kind: 'modify', path: 'c' }, ctx)).toBeUndefined()
    expect(bannerFor({ kind: 'modify', path: 'a' }, { ...ctx, draft: 'x', savedText: 'x' })).toBeUndefined()
    expect(bannerFor({ kind: 'modify', path: 'a' }, { ...ctx, draft: 'x', savedText: 'y' })).toBe('changed')
  })
})
import { inspectNote, noteFields } from '../src/metabind/noteFields'
import { resolveMetaBind } from '../src/provider/capabilities'
import { fakeMetaBind, inline, PATH, ports } from './fakeMetaBind'

it('matches the real note report count and filters draft lines without renumbering', async () => {
  const plugin = fakeMetaBind(), draft = [inline('INPUT[text:a]'), 'plain', inline('INPUT[toggle:b]')].join('\n')
  const bridge = ports({ readNote: async () => '' }, plugin)
  const resolved = resolveMetaBind({ state: 'ready', plugin }, 'note_fields')
  if (!resolved.ok) throw new Error('Missing parser')
  const result = await inspectNote(bridge, resolved.parser, resolved.settings, { path: PATH, text: draft }, undefined, undefined, resolved.math)
  const report = await noteFields(bridge, resolved.parser, resolved.settings, { path: PATH, text: draft }, undefined, resolved.math)
  expect(report.text).toContain(`${result.entries.length} Meta Bind declarations`)
  expect(checkModel({ inspection: result, shown: 100, showOk: true, checking: false, labels: TEXT.en }).summary).toBe(TEXT.en.summary(result.entries.length, result.entries.filter(e => e.diagnostics.length).length))
  expect(checkModel({ inspection: result, lines: [3, 3], shown: 100, showOk: true, checking: false, labels: TEXT.en }).rows.map(r => r.line)).toEqual([3])
})
it('uses the localized word for every field kind', () => {
  for (const kind of Object.keys(TEXT.en.kind)) {
    const item = entry(1, 'error'); item.declaration.kind = kind
    expect(model([item]).rows[0].label).toContain(`\u00b7 ${TEXT.en.kind[kind]} \u00b7`)
  }
})

it('shows fix hints with the problems and Meta Bind code frames apart', () => {
  const item = { declaration: { line: 4, kind: 'INPUT', source: 'INPUT[toogle:done]' }, diagnostics: [{ level: 'error', effect: 'Unknown type.', position: '1 | INPUT[toogle:done]\n          ^^^^^^' }], facts: ['Input type: invalid.', 'Did you mean toggle?'], hints: ['Did you mean toggle?'] }
  const m = checkModel({ inspection: { path: 'N.md', entries: [item], evidencePaths: ['N.md'] } as unknown as NoteInspection, shown: 100, showOk: false, checking: false, labels: TEXT.en })
  expect(m.rows[0].problems).toEqual([{ text: 'Unknown type.', frame: '1 | INPUT[toogle:done]\n          ^^^^^^' }, { text: 'Did you mean toggle?' }])
  expect(m.rows[0].facts).toEqual(['Input type: invalid.'])
  expect(copyText(m)).toBe('- L4 INPUT[toogle:done] \u2014 Unknown type.; Did you mean toggle?')
})
