import { expect, it, vi } from 'vitest'
import { checkAnswer as check } from '../src/metabind/answerCheck'
import { createBridgeRuntime } from '../src/provider/provider'
import { fakeMetaBind, fence, inline, ports, PATH } from './fakeMetaBind'

const checkAnswer = (request: unknown, status: Parameters<typeof check>[1]) => check(request, status, () => PATH)

it('scans fenced examples and skips placeholders', () => {
  const text = [inline('INPUT[text:x]'), '```text', inline('INPUT[text:y]'), '```', '````markdown', '```meta-bind', 'INPUT[select:z]', '```', '````', inline('INPUT[...]'), inline('INPUT[slider(...):p]')].join('\n')
  expect(checkAnswer({ text }, ports().metaBind)).toEqual({ version: 1, checked: 3, problems: [] })
  const invalid = ['~~~md', inline('INPUT[select:x]'), '~~~', '````text', '```meta-bind', 'INPUT[text:x', '```', '````'].join('\n')
  expect(checkAnswer({ text: invalid }, ports().metaBind).problems).toEqual([{ line: 2, code: 'block_only_inline' }, { line: 5, code: 'not_closed' }])
})

it('maps diagnostics and caps problems', () => {
  const plugin = fakeMetaBind()
  const parser = plugin.api.mb.inputFieldParser
  const original = parser.fromStringAndValidate
  vi.spyOn(parser, 'fromStringAndValidate').mockImplementation((source, path) => {
    const result = original(source, path)
    if (source.includes('mystery')) result.errorCollection.errors.push({ errorLevel: 'ERROR', effect: 'Failed', cause: 'Expected an input field type' })
    if (source.includes('broken')) result.errorCollection.errors.push({ errorLevel: 'ERROR', effect: 'Failed', cause: 'unexpected' })
    return result
  })
  const text = [inline('INPUT[text:x'), inline('INPUT[select:x]'), inline('INPUT[mystery:x]'), inline('INPUT[text(min(1)):x]'), fence('meta-bind-button', '{'), inline('INPUT[broken:x]')].join('\n')
  expect(checkAnswer({ text }, ports({}, plugin).metaBind).problems.map(({ code }) => code)).toEqual(['not_closed', 'block_only_inline', 'unknown_type', 'invalid_argument', 'block_invalid', 'parse_error'])
  const many = checkAnswer({ text: Array(25).fill(inline('INPUT[text:x')).join('\n') }, ports().metaBind)
  expect(many.checked).toBe(25)
  expect(many.problems).toEqual(Array.from({ length: 20 }, (_, i) => ({ line: i + 1, code: 'not_closed' })))
})

it('normalizes targets before parsing and preserves arguments and memory', () => {
  const plugin = fakeMetaBind()
  const input = vi.spyOn(plugin.api.mb.inputFieldParser, 'fromStringAndValidate')
  const view = vi.spyOn(plugin.api.mb.viewFieldParser, 'fromStringAndValidate')
  const text = [inline("INPUT[text(option('a:#b')):Missing#value]"), inline('VIEW[{Missing#x}][math:Missing#y]'), inline('INPUT[text:memory^value]')].join('\n')
  expect(checkAnswer({ text }, ports({}, plugin).metaBind)).toEqual({ version: 1, checked: 3, problems: [] })
  expect(input.mock.calls.map(([source]) => source)).toEqual(["INPUT[text(option('a:#b')):value]", 'INPUT[text:memory^value]'])
  expect(view.mock.calls[0][0]).toBe('VIEW[{x}][math:y]')
  expect(plugin.forbidden).not.toHaveBeenCalled()
})

it('handles invalid requests and unavailable Meta Bind', () => {
  const status = ports().metaBind
  for (const request of [null, 2, {}, { text: 4 }, { text: 'x'.repeat(20001) }, { text: '```text\n`INPUT[' }]) expect(() => checkAnswer(request, status)).not.toThrow()
  expect(checkAnswer({ text: 'x'.repeat(20001) }, status).checked).toBe(0)
  expect(checkAnswer({ text: inline('INPUT[text:x]') }, () => ({ state: 'missing' })).checked).toBe(0)
})

it('updates advertised members independently', () => {
  let answer = false
  const runtime = createBridgeRuntime(ports({ answerCheckSupported: () => answer }), '0.1.0')
  const { provider } = runtime
  const original = [provider.describeAssets, provider.readAsset, provider.toolAvailability]
  expect(provider.answerCheck).toBeUndefined()
  answer = true
  runtime.syncHostMembers()
  expect(Object.getOwnPropertyDescriptor(provider, 'answerCheck')).toMatchObject({ value: { version: 1, check: expect.any(Function) } })
  expect([provider.describeAssets, provider.readAsset, provider.toolAvailability]).toEqual(original)
  answer = false
  runtime.syncHostMembers()
  expect(provider.answerCheck).toBeUndefined()
  expect([provider.describeAssets, provider.readAsset, provider.toolAvailability]).toEqual(original)
  runtime.dispose()
})

it('skips Korean placeholders', () => {
  const text = [inline('VIEW[식][종류:대상]'), inline('INPUT[종류:속성]')].join('\n')
  expect(checkAnswer({ text }, ports().metaBind).checked).toBe(0)
})

it('uses an existing note and returns empty for an empty vault', () => {
  const plugin = fakeMetaBind()
  const opts = ports({}, plugin)
  const parser = vi.spyOn(plugin.api.mb.inputFieldParser, 'fromStringAndValidate')
  const text = [inline('INPUT[toggle:done]'), inline('VIEW[{a}][text]')].join('\n')
  expect(check({ text }, opts.metaBind, opts.anyNotePath)).toEqual({ version: 1, checked: 2, problems: [] })
  expect(parser).toHaveBeenCalledWith('INPUT[toggle:done]', PATH)
  expect(check({ text }, opts.metaBind, () => undefined)).toEqual({ version: 1, checked: 0, problems: [] })
  expect(check({ text }, opts.metaBind, () => 'answer-check.md').problems).toHaveLength(2)
  expect(checkAnswer({ text: inline('VIEW[{a}][progressBar:a]') }, opts.metaBind).problems).toEqual([{ line: 1, code: 'unknown_type' }])
})

it('reports unwrapped declarations only inside text fences after placeholder filtering', () => {
  const text = ['INPUT[toggle:outside]', '```text', 'INPUT[toggle:done]', 'INPUT[...]', '```', '```md', 'VIEW[{a}][text]', '```', '```meta-bind', 'INPUT[toggle:done]', '```'].join('\n')
  expect(checkAnswer({ text }, ports().metaBind)).toEqual({ version: 1, checked: 3, problems: [{ line: 3, code: 'not_wrapped' }, { line: 7, code: 'not_wrapped' }] })
})

it('checks declarations quoted inside double-backtick code spans', () => {
  const quoted = (source: string) => '`` `' + source + '` ``'
  const text = [quoted('INPUT[toggle:done]'), quoted('VIEW[text: a-note#status]'),
    '```text', quoted('INPUT[toggle:done]'), quoted('VIEW[text: a-note#status]'), '```'].join('\n')
  const plugin = fakeMetaBind()
  const parser = plugin.api.mb.viewFieldParser
  const original = parser.fromString
  vi.spyOn(parser, 'fromString').mockImplementation((source) => {
    const result = original(source)
    if (source === 'VIEW[text: a-note#status]') result.errorCollection.errors.push({ errorLevel: 'ERROR', effect: 'Failed', cause: 'Invalid syntax' })
    return result
  })
  const result = checkAnswer({ text }, ports({}, plugin).metaBind)
  expect(result.checked).toBe(4)
  expect(result.problems.map(({ line }) => line)).toEqual([2, 5])
})

it('checks button reference syntax without requiring a definition', () => {
  const text = ['BUTTON[new-meeting]', 'BUTTON[a, b]', 'BUTTON[]', 'BUTTON[a,]', 'BUTTON[a'].map(inline).join('\n')
  expect(checkAnswer({ text }, ports().metaBind)).toEqual({ version: 1, checked: 5, problems: [
    { line: 3, code: 'parse_error' }, { line: 4, code: 'parse_error' }, { line: 5, code: 'not_closed' },
  ] })
})
