import { expect, it } from 'vitest'
import { checkAnswer } from '../src/metabind/answerCheck'
import { reasonFor } from '../src/provider/availability'
import { createBridgeRuntime } from '../src/provider/provider'
import { META_ERROR, META_EVIDENCE_PATHS } from '../src/provider/protocol'
import { inline, PATH, ports } from './fakeMetaBind'

it('reports saved note scan and displayed declaration scope', async () => {
  const markdown = [inline('INPUT[text:status]'), '', inline('INPUT[text:status]')].join('\n')
  const provider = createBridgeRuntime(ports({ readNote: async () => markdown, frontmatter: () => ({ status: 'ok' }) }), '1').provider
  const whole = await provider.callTool('note_fields', { path: PATH })
  expect(whole.content[0].text).toContain('2 Meta Bind declarations — 2 ok, 0 warnings, 0 errors.')
  const filtered = await provider.callTool('note_fields', { path: PATH, from_line: 3 })
  expect(filtered.content[0].text).toContain('Scanned the whole note: 2 declarations; displayed declaration lines 3–3 (from_line=3).')
  const past = await provider.callTool('note_fields', { path: PATH, from_line: 9 })
  expect(past.content[0].text).toContain('2 declarations; no declarations displayed')
})

it('rejects omitted extensions with only an existing exact visible candidate', async () => {
  const provider = createBridgeRuntime(ports(), '1').provider
  const result = await provider.callTool('note_fields', { path: 'Projects/Alpha' })
  expect(result._meta?.[META_ERROR]).toMatchObject({ code: 'INVALID_ARGUMENT' })
  expect(result._meta?.[META_EVIDENCE_PATHS]).toEqual([PATH])
  expect(result.content[0].text).toContain(PATH)
  expect((await provider.callTool('note_fields', { path: 'Absent' }))._meta?.[META_EVIDENCE_PATHS]).toBeUndefined()
  expect((await provider.callTool('note_fields', { path: PATH })).isError).toBeUndefined()
})

it('keeps empty draft valid and saved warnings neutral', async () => {
  const provider = createBridgeRuntime(ports({ readNote: async () => inline('VIEW[{missing}][text]') }), '1').provider
  const empty = await provider.callTool('note_fields', { path: PATH, text: '' })
  expect(empty.content[0].text).toContain('The text is valid for this note.')
  expect(empty.content[0].text).not.toContain('Insert it')
  const saved = await provider.callTool('note_fields', { path: PATH })
  expect(saved.content[0].text).toContain('warnings or errors')
  expect(saved.content[0].text).not.toContain('Fix the lines')
  const valid = await provider.callTool('note_fields', { path: PATH, text: inline('INPUT[toggle:done]') })
  expect(valid.content[0].text).toContain('Insert it with the host')
})

it('reports similar input property without changing answer validation', async () => {
  const options = ports({ frontmatter: () => ({ status: 'ok' }) })
  const text = inline('INPUT[text:statuz]')
  const result = await createBridgeRuntime(options, '1').provider.callTool('note_fields', { path: PATH, text })
  expect(result.content[0].text).toContain('Similar existing property: status.')
  expect(checkAnswer({ text }, options.metaBind, () => PATH)).toEqual({ version: 1, checked: 1, problems: [] })
  const exact = await createBridgeRuntime(options, '1').provider.callTool('note_fields', { path: PATH, text: inline('INPUT[text:status]') })
  expect(exact.content[0].text).not.toContain('Similar existing property')
})

it('lists all missing APIs and preserves available state', () => {
  for (const locale of ['en', 'ko'] as const) {
    const reason = reasonFor({ ok: false, problem: 'api_missing', missing: ['api.one', 'api.two'] }, locale)
    expect(reason).toContain('api.one, api.two')
  }
  expect(reasonFor({ ok: true, parser: {} as never, settings: {} }, 'en')).toBeUndefined()
})

it('explains omitted link and image displays while retaining text displays', async () => {
  const provider = createBridgeRuntime(ports({ frontmatter: () => ({ status: 'ok' }) }), '1').provider
  for (const type of ['link', 'image']) {
    const result = await provider.callTool('note_fields', { path: PATH, text: inline(`VIEW[{status}][${type}]`) })
    expect(result.content[0].text).toContain('Display omitted: link and image rendering is not evaluated by this bridge.')
  }
  const result = await provider.callTool('note_fields', { path: PATH, text: inline('VIEW[{status}][text]') })
  expect(result.content[0].text).toContain('Display: ok')
  expect(result.content[0].text).not.toContain('Display omitted')
})

it('counts omitted options and bounds the added result text', async () => {
  const provider = createBridgeRuntime(ports(), '1').provider
  const choices = Array.from({ length: 100 }, (_, i) => `option(choice${i}xxxxxxxx)`)
  const result = await provider.callTool('note_fields', { path: PATH, text: inline(`INPUT[inlineSelect(${choices.join(',')}):done]`) })
  const optionLine = result.content[0].text.split('\n').find((line) => line.includes('Allowed options:'))!
  expect(optionLine).toMatch(/\(\d+ omitted\)/)
  expect(optionLine.length).toBeLessThanOrEqual(902)
  expect(result.content[0].text.length + 1 + JSON.stringify((result as { structuredContent?: unknown }).structuredContent ?? {}).length).toBeLessThan(8000)
  const normal = await provider.callTool('note_fields', { path: PATH, text: inline('INPUT[inlineSelect(option(a),option(b)):done]') })
  expect(normal.content[0].text).toContain('Allowed options: "a", "b".')
  expect(normal.content[0].text).not.toContain('omitted)')
})

it('says that double quotes around a choice are saved with the value', async () => {
  const provider = createBridgeRuntime(ports(), '1').provider
  const fact = async (choices: string) => (await provider.callTool('note_fields', { path: PATH, text: inline(`INPUT[inlineSelect(${choices}):done]`) })).content[0].text.split('\n').find((line) => line.includes('double quotes'))?.trim()
  expect(await fact('option("", All),option(a)')).toBe('The double quotes in "\\"\\"" are saved as part of the value. To save it without them, write \'\' in its place.')
  expect(await fact('option("todo"),option(done)')).toBe('The double quotes in "\\"todo\\"" are saved as part of the value. To save it without them, write todo in its place.')
  expect(await fact('option("a", A),option(b),option("c")')).toContain('"\\"a\\"" and in 1 more choice are saved')
  expect(await fact('option("a"),option("b"),option("c")')).toContain(' and in 2 more choices are saved')
  // Meta Bind reads digits, true, false and null as values of their own kind, whatever quotes stand around them.
  expect(await fact(`option("${'1234567890'.repeat(5)}")`)).toMatch(/ are saved as part of the value\. Without them it is saved as a number, not as text\.$/)
  expect(await fact('option("true"),option(b)')).toContain('Without them it is saved as a true/false value, not as text.')
  const long = await fact(`option("${'x'.repeat(500)}"),option(a)`)
  expect(long).toContain('write single quotes instead.')
  expect(long!.length).toBeLessThan(200)
  for (const fine of ["option('', All),option(a)", 'option(a),option(b)', 'option([[Kim]], Kim)', 'option(say "hi")']) expect(await fact(fine), fine).toBeUndefined()
})
