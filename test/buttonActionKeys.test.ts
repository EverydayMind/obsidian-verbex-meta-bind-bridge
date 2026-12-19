import { expect, it, vi } from 'vitest'
import { buttonActionDiagnostics } from '../src/metabind/buttonActionKeys'
import { createBridgeRuntime } from '../src/provider/provider'
import { errors, fakeMetaBind, fence, inline, PATH, ports } from './fakeMetaBind'

const types = ['command', 'js', 'open', 'input', 'sleep', 'templaterCreateNote', 'runTemplaterFile', 'updateMetadata', 'createNote', 'replaceInNote', 'replaceSelf', 'regexpReplaceInNote', 'insertIntoNote', 'inlineJS']
it.each(types)('finds missing and unknown keys for %s', (type) => {
  const diagnostics = buttonActionDiagnostics({ label: 'x', style: 'default', action: { type, strange: 1 } })
  expect(diagnostics).toHaveLength(1)
  expect(diagnostics[0].effect).toContain('This action has no')
  expect(diagnostics[0].effect).toContain('has keys Meta Bind does not know: strange')
})

it('describes all updateMetadata problems and config errors', () => {
  const diagnostics = buttonActionDiagnostics({ action: { type: 'updateMetadata', metadata: { status: 'done', done: true } } })
  expect(diagnostics.map((item) => item.effect)).toEqual([
    'Meta Bind rejects the button: it has no label and style.',
    'Meta Bind rejects action 1 (updateMetadata). An updateMetadata action needs bindTarget, evaluate and value. This action has no bindTarget, no evaluate and no value, and has keys Meta Bind does not know: metadata. evaluate is false for a plain value. One updateMetadata action changes one property; to change two properties, use two updateMetadata actions, each with bindTarget, evaluate and value.',
  ])
  expect(buttonActionDiagnostics({}).map(({ effect }) => effect)).toContain('Meta Bind rejects the button: it has no action or actions.')
  expect(buttonActionDiagnostics({ action: {} }).at(-1)?.effect).toContain('it has no type')
  expect(buttonActionDiagnostics({ action: { type: 'future' } }).at(-1)?.effect).toContain('type "future" is not a Meta Bind action type')
  expect(buttonActionDiagnostics({ actions: [{ type: 'sleep', ms: 1 }, { type: 'sleep' }] }).at(-1)?.effect).toContain('action 2')
  expect(buttonActionDiagnostics({ action: { type: 'sleep', ms: 1, extra: true } }).at(-1)?.effect).toContain('This action has keys Meta Bind does not know: extra.')
})

it('keeps the original parser message for a format-only failure', async () => {
  const plugin = fakeMetaBind()
  vi.spyOn(plugin.api.mb.buttonParser, 'fromString').mockReturnValue({ config: undefined, ...errors({ errorLevel: 'ERROR', effect: 'Failed to parse', cause: 'The validation for the button config failed' }) })
  const provider = createBridgeRuntime(ports({}, plugin), '0.1.0').provider
  const text = fence('meta-bind-button', JSON.stringify({ label: 'x', style: 'default', action: { type: 'sleep', ms: 'bad' } }))
  expect((await provider.callTool('note_fields', { path: PATH, text })).content[0].text).toContain('The validation for the button config failed')
})

it('replaces a rejected parser message and connects invalid button ids', async () => {
  const source = JSON.stringify({ id: 'bad', label: 'x', style: 'default', action: { type: 'updateMetadata', metadata: {} } })
  const text = fence('meta-bind-button', source) + '\n' + inline('BUTTON[bad]')
  const provider = createBridgeRuntime(ports(), '0.1.0').provider
  const result = (await provider.callTool('note_fields', { path: PATH, text })).content[0].text
  expect(result).toContain('This action has no bindTarget, no evaluate and no value')
  expect(result).toContain('the meta-bind-button block with this id (L1) is invalid')
  expect(result).not.toContain('The validation for the button config failed')
})
