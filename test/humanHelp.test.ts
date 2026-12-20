import { expect, it } from 'vitest'
import { helpModel } from '../src/human/model'
import { TEXT } from '../src/human/text'
import { TOPICS } from '../src/guide/content'
import type { GuideEnvironment } from '../src/guide/environment'

const env: GuideEnvironment = { dependencies: { 'templater-obsidian': { state: 'on', version: '1.2.3' }, dataview: { state: 'older', version: '0.1.2' }, 'js-engine': { state: 'off' } }, settings: { enableJs: false } }
it('has matching label keys in both languages', () => {
  const keys = (v: object): unknown => Object.fromEntries(Object.entries(v).sort().map(([k, x]) => [k, x && typeof x === 'object' ? keys(x) : true]))
  expect(keys(TEXT.en)).toEqual(keys(TEXT.ko))
})
it('renders each help topic without tool settings or dependency versions', () => {
  for (const locale of ['en', 'ko'] as const) for (const topic of TOPICS) {
    const m = helpModel({ topic, env, verdicts: new Map(), locale, labels: TEXT[locale] })
    const text = JSON.stringify(m)
    expect(text).not.toMatch(/\d+\.\d+\.\d+/)
    for (const part of m.blocks.filter(b => b.kind === 'setting')) expect(JSON.stringify(part)).not.toMatch(/\b(enableJs|excludedFolders|inputFieldTemplates|buttonTemplates|devMode|syncInterval)\b|\(topic|\(\uC8FC\uC81C/)
  }
})
it('finds a named entry and suggests close names', () => {
  const base = { topic: 'inputs' as const, env, verdicts: new Map(), locale: 'en' as const, labels: TEXT.en }
  expect(JSON.stringify(helpModel({ ...base, name: 'SLIDER' }))).toContain('slider')
  expect(helpModel({ ...base, name: 'sliderr' }).blocks.some(b => b.kind === 'missing')).toBe(true)
})
import { CONTENT, type Example } from '../src/guide/content'
import type { ExampleVerdict } from '../src/guide/examples'
it('renders every verdict and environment state in both languages', () => {
  const example = CONTENT.overview.blocks.find(b => b.kind === 'example')
  if (!example || example.kind !== 'example') throw new Error('Missing example')
  for (const locale of ['en', 'ko'] as const) for (const code of Object.keys(TEXT[locale].verdict) as ExampleVerdict['code'][]) {
    const verdicts = new Map<Example, ExampleVerdict | undefined>([[example.example, { code, detail: 'detail' }]])
    const m = helpModel({ topic: 'overview', env, verdicts, locale, labels: TEXT[locale] })
    expect(m.blocks.some(b => b.kind === 'example' && b.verdict?.startsWith(TEXT[locale].verdict[code]))).toBe(true)
    expect(m.environment.map(row => row.value)).toEqual([TEXT[locale].envOn, TEXT[locale].envJsOff, TEXT[locale].envOn, TEXT[locale].envOlder, TEXT[locale].envOff])
  }
})

import { ENTRIES } from '../src/guide/lookup'
it('looks up every entry without tool ids or plugin versions, with each plugin on', () => {
  const on: GuideEnvironment = { dependencies: { 'templater-obsidian': { state: 'on', version: '2.2.3' }, dataview: { state: 'on', version: '0.5.67' }, 'js-engine': { state: 'on', version: '0.3.5' } }, settings: { enableJs: true } }
  for (const environment of [env, on]) for (const locale of ['en', 'ko'] as const) for (const entry of ENTRIES) {
    const m = helpModel({ topic: entry.topic, name: entry.name, env: environment, verdicts: new Map(), locale, labels: TEXT[locale] })
    const text = m.blocks.map(b => b.text).join('\n')
    expect(text, entry.key).not.toMatch(/\d+\.\d+\.\d+/)
    expect(text, entry.key).not.toMatch(/^(?:input|arg|view|viewarg|action|setting) /m)
    expect(text, entry.key).not.toContain('\u2014 on (')
    expect(m.blocks.some(b => b.kind === 'missing'), entry.key).toBe(false)
  }
})
it('says what a button action needs in words', () => {
  const on: GuideEnvironment = { dependencies: { 'templater-obsidian': { state: 'on', version: '2.2.3' }, dataview: { state: 'off' }, 'js-engine': { state: 'off' } }, settings: { enableJs: false } }
  const text = (name: string, locale: 'en' | 'ko', environment = env) => helpModel({ topic: 'buttons', name, env: environment, verdicts: new Map(), locale, labels: TEXT[locale] }).blocks.map(b => b.text).join('\n')
  expect(text('templaterCreateNote', 'en', on)).toContain('templaterCreateNote needs Templater: On.')
  expect(text('inlineJS', 'en')).toContain('inlineJS needs JS Engine: Not installed or turned off. Meta Bind JavaScript: Off')
  expect(text('updateMetadata', 'en')).toContain('Needs only Meta Bind.')
  expect(text('updateMetadata', 'ko')).toContain(TEXT.ko.needsOnlyMetaBind)
  expect(text('templaterCreateNote', 'ko', on)).toContain(TEXT.ko.needsLine('templaterCreateNote', 'Templater', TEXT.ko.envOn))
})

it('names topics by their labels in the help text', () => {
  for (const locale of ['en', 'ko'] as const) {
    const text = helpModel({ topic: 'overview', env, verdicts: new Map(), locale, labels: TEXT[locale] }).blocks.map(b => b.text).join('\n')
    expect(text).not.toMatch(/(?:[Tt]opics?|\uC8FC\uC81C):? (?:overview|inputs|bind_targets|views|buttons|templates|javascript|settings|troubleshooting)\b/)
    expect(text).toContain(TEXT[locale].topics.troubleshooting)
  }
})

import { ENTRY_NOTES } from '../src/guide/content'
import { SETTINGS } from '../src/guide/facts'
it('removes internal identifiers from human help text', () => {
  const on: GuideEnvironment = { dependencies: { 'templater-obsidian': { state: 'on', version: '1.0' }, dataview: { state: 'on', version: '1.0' }, 'js-engine': { state: 'on', version: '1.0' } }, settings: { enableJs: true } }
  for (const environment of [env, on]) for (const locale of ['en', 'ko'] as const) for (const item of [...TOPICS.map(topic => ({ topic, name: undefined })), ...ENTRIES]) {
    const blocks = helpModel({ topic: item.topic, name: item.name, env: environment, verdicts: new Map(), locale, labels: TEXT[locale] }).blocks
    const text = blocks.map(b => b.kind === 'example' ? [b.caption, b.verdict].join(' ') : b.text).join('\n')
    for (const key of Object.keys(SETTINGS)) expect(text, `${item.topic}/${item.name}/${locale}`).not.toMatch(new RegExp(`(^|[^A-Za-z0-9_])${key}([^A-Za-z0-9_]|$)`))
    expect(text).not.toContain('note_fields')
    expect(text).not.toContain('meta_bind_guide')
    expect(text).not.toContain('{"')
  }
})
it('uses localized help labels and argument notes', () => {
  const text = (topic: typeof TOPICS[number], locale: 'en' | 'ko', name?: string) => helpModel({ topic, name, env, verdicts: new Map(), locale, labels: TEXT[locale] }).blocks.map(b => b.text).join('\n')
  for (const locale of ['en', 'ko'] as const) {
    expect(text('inputs', locale)).toContain(TEXT[locale].helpByName)
    expect(text('troubleshooting', locale)).toContain(TEXT[locale].helpCheckOneNote(TEXT[locale].commandCheckNote))
  }
  expect(text('inputs', 'en', 'date')).toContain('"Date format"')
  expect(text('inputs', 'en', 'date')).not.toContain('preferredDateFormat')
  expect(text('javascript', 'en')).toContain('"Enable JavaScript"')
  expect(text('inputs', 'ko', 'suggester')).toContain(`- optionQuery: ${ENTRY_NOTES['arg:optionQuery'].ko}`)
  expect(text('inputs', 'ko', 'suggester')).toContain(TEXT.ko.relatedInputs('select, inlineSelect'))
})
