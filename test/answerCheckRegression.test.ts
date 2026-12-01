import { expect, it, vi } from 'vitest'
import { checkAnswer } from '../src/metabind/answerCheck'
import { createBridgeRuntime } from '../src/provider/provider'
import { fakeMetaBind, inline, PATH, ports } from './fakeMetaBind'

const check = (text: string, plugin = fakeMetaBind()) => checkAnswer({ text }, ports({}, plugin).metaBind, () => PATH)

it('tracks outer fences, spaced info strings and LF line numbers', () => {
  const text = ['~~~js', '```text', inline('INPUT[select:x]'), '```', '~~~', '``` text', inline('INPUT[select:x]'), '```', 'ignored\r' + inline('INPUT[select:x]')].join('\n')
  expect(check(text)).toEqual({ version: 1, checked: 2, problems: [{ line: 7, code: 'block_only_inline' }, { line: 9, code: 'block_only_inline' }] })
  expect(check('```text\n`INPUT[text:x')).toEqual({ version: 1, checked: 1, problems: [{ line: 2, code: 'not_wrapped' }] })
})

it('treats a fence without a language as a sample to paste', () => {
  const text = ['```', 'INPUT[toggle:y]', '```', '```js', 'INPUT[toggle:z]', '```'].join('\n')
  expect(check(text)).toEqual({ version: 1, checked: 1, problems: [{ line: 2, code: 'not_wrapped' }] })
})

it('closes a meta-bind fence left open at the end of a sample', () => {
  const text = ['```text', '- rate:', '```meta-bind', 'VIEW[{a}][math]%', '```', '```'].join('\n')
  expect(check(text)).toEqual({ version: 1, checked: 1, problems: [{ line: 3, code: 'not_closed' }] })
})

it('distinguishes literal templates from placeholders', () => {
  const word = String.fromCodePoint(0xc2dd)
  const text = [`VIEW[${word}][text]`, 'VIEW[{x}][]', 'VIEW[{x}][:x]', `VIEW[${word}]`, `VIEW[${word}][${word}:x]`, `INPUT[${word}:x]`, 'INPUT[...]'].map(inline).join('\n')
  expect(check(text).checked).toBe(3)
})

it('preserves invalid paths, memory and escaped references', () => {
  const plugin = fakeMetaBind()
  const input = vi.spyOn(plugin.api.mb.inputFieldParser, 'fromStringAndValidate')
  const view = vi.spyOn(plugin.api.mb.viewFieldParser, 'fromString')
  const text = ["INPUT[text:Today's Note#x]", 'INPUT[text:bad|note#x]', 'INPUT[text:globalMemory^Missing#x]', 'VIEW[\\{Missing#x\\}][text:Missing#y]'].map(inline).join('\n')
  const result = check(text, plugin)
  expect(input.mock.calls.map(([source]) => source)).toEqual(['INPUT[text:x]', 'INPUT[text:bad|note#x]', 'INPUT[text:globalMemory^Missing#x]'])
  expect(view.mock.calls[0][0]).toBe('VIEW[\\{Missing#x\\}][text:y]')
  expect(result.problems.map(({ line }) => line)).toContain(2)
})

it('notifies once after discovery without an event loop', async () => {
  let enabled = false
  let notifications = 0
  const runtime = createBridgeRuntime(ports({ answerCheckSupported: () => enabled, membersChanged: () => { notifications++; runtime.provider.describe() } }), '1')
  enabled = true
  runtime.provider.describe()
  runtime.provider.describe()
  expect(notifications).toBe(0)
  await Promise.resolve()
  await Promise.resolve()
  expect(notifications).toBe(1)
  runtime.provider.describe()
  await Promise.resolve()
  expect(notifications).toBe(1)
  runtime.dispose()
})

it('finds the first VIEW closing bracket through property subscripts', () => {
  const plugin = fakeMetaBind()
  const parser = vi.spyOn(plugin.api.mb.viewFieldParser, 'fromString')
  const text = inline('VIEW[{Missing#rows[0]}][text:Missing#value]')
  check(text, plugin)
  expect(parser.mock.calls[0][0]).toBe('VIEW[{rows[0]}][text:value]')
})
