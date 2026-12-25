import { expect, it } from 'vitest'
import { ENTRY_NOTES, FILTER_A_TABLE, IMAGE_OPTION_QUERY_NOTE, ONE_CHOICE_INPUTS, OPTION_QUERY_NEEDS } from '../src/guide/content'
import { ARGUMENT_NEEDS, INPUT_ARGUMENTS, INPUT_FAMILIES, INPUT_TYPES } from '../src/guide/facts'
import { ENTRIES } from '../src/guide/lookup'
import { renderGuide } from '../src/guide/render'
import type { GuideEnvironment } from '../src/guide/environment'

const off: GuideEnvironment = { dependencies: { 'templater-obsidian': { state: 'off' }, dataview: { state: 'off' }, 'js-engine': { state: 'off' } }, settings: { enableJs: false } }
const on: GuideEnvironment = { dependencies: { 'templater-obsidian': { state: 'on', version: '1.0' }, dataview: { state: 'on', version: '0.5.67' }, 'js-engine': { state: 'on', version: '1.0' } }, settings: { enableJs: true } }
const args = (name: string) => Object.entries(INPUT_ARGUMENTS).filter(([, a]) => !a.types || a.types.includes(name)).map(([n]) => n)
const show = (name: string, env = off) => renderGuide({ topic: 'inputs', name }, env, new Map(), 'en')
it('renders ordered input argument notes, dependency and related inputs', () => {
  const lines = show('suggester').split('\n'), start = lines.findIndex(x => x.startsWith('inline; stores ')) + 1
  expect(lines.slice(start, start + args('suggester').length + 3)).toEqual([...args('suggester').map(n => `- ${n}: ${ENTRY_NOTES['arg:' + n].en}`), 'optionQuery choices needs Dataview \u2014 not on in this vault.', FILTER_A_TABLE.en, 'Related inputs: select, inlineSelect.'])
  expect(show('suggester', on)).toContain('optionQuery choices needs Dataview \u2014 on (0.5.67).')
  expect(show('imageSuggester')).toContain(`- optionQuery: ${IMAGE_OPTION_QUERY_NOTE.en}`)
  expect(show('imageSuggester')).not.toContain('choices needs Dataview')
  expect(show('imageSuggester')).toContain('Related inputs: imageListSuggester.')
  expect(show('date')).toContain('Related inputs: datePicker, dateTime, time.')
  expect(show('toggle')).not.toContain('Related inputs:')
  expect(show('toggle')).toContain(`- ${args('toggle')[0]}: `)
})
it('says how a table of the same note reads the chosen value, for inputs that store one choice', () => {
  for (const name of Object.keys(INPUT_TYPES)) expect(show(name).includes(FILTER_A_TABLE.en), name).toBe(ONE_CHOICE_INPUTS.includes(name))
  for (const locale of ['en', 'ko'] as const) {
    expect(renderGuide({ topic: 'bind_targets' }, off, new Map(), locale)).toContain(FILTER_A_TABLE[locale])
    for (const code of ['WHERE !this.person OR owner = this.person', 'if(this.person, owner == this.person, true)', 'option([[Kim]], Kim)', 'this["due date"]', 'row["due date"]', 'note["due date"]']) expect(FILTER_A_TABLE[locale]).toContain(code)
  }
  expect(renderGuide({ topic: 'views' }, off, new Map(), 'en')).toContain('For a table of notes filtered by a chosen value use a Dataview or Bases block, see topic bind_targets.')
})
it('renders the optionQuery argument dependency and image exception after applies-to', () => {
  const lines = show('optionQuery').split('\n'), start = lines.findIndex(x => x.startsWith('Applies to:')) + 1
  expect(lines.slice(start, start + 2)).toEqual([`${OPTION_QUERY_NEEDS.arg.en} needs Dataview \u2014 not on in this vault.`, `imageSuggester, imageListSuggester: ${IMAGE_OPTION_QUERY_NOTE.en}`])
})
it('keeps input families and argument dependency facts complete and consistent', () => {
  const all = INPUT_FAMILIES.flat()
  expect(new Set(all).size).toBe(all.length)
  expect([...all].sort()).toEqual(Object.keys(INPUT_TYPES).filter(n => n !== 'toggle').sort())
  for (const n of ARGUMENT_NEEDS.optionQuery.types) expect(INPUT_ARGUMENTS.optionQuery.types).toContain(n)
  for (const n of ['imageSuggester', 'imageListSuggester']) expect(ARGUMENT_NEEDS.optionQuery.types).not.toContain(n)
  for (const n of Object.keys(INPUT_TYPES)) for (const a of args(n)) for (const locale of ['en', 'ko'] as const) expect(ENTRY_NOTES['arg:' + a]?.[locale], `${n}/${a}/${locale}`).toBeTruthy()
})
it('keeps every input and argument result within 4000 characters', () => {
  for (const entry of ENTRIES.filter(e => e.kind === 'input' || e.kind === 'arg')) for (const locale of ['en', 'ko'] as const) for (const env of [off, on]) expect(renderGuide({ topic: entry.topic, name: entry.name }, env, new Map(), locale).length, `${entry.key}/${locale}`).toBeLessThanOrEqual(4000)
})
