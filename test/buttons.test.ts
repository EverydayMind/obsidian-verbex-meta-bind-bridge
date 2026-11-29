import { describe, expect, it } from 'vitest'
import { createBridgeRuntime } from '../src/provider/provider'
import { META_EVIDENCE_PATHS } from '../src/provider/protocol'
import { fakeMetaBind, fence, inline, OTHER, PATH, ports } from './fakeMetaBind'

const block = (id: string, action: object) => fence('meta-bind-button', JSON.stringify({ id, label: 'Test', style: 'default', action }))

describe('button inspection', () => {
  it('compares raw YAML and validated config at both levels', async () => {
    const yaml = 'label: New note\nstyle: primary\nunknownKey: x\naction:\n  type: createNote\n  fileName: Meeting\n  folderPath: Projects\n  template: Templates/Meeting.md'
    const parseYaml = (source: string) => {
      expect(source).toBe(yaml)
      return { label: 'New note', style: 'primary', unknownKey: 'x', action: { type: 'createNote', fileName: 'Meeting', folderPath: 'Projects', template: 'Templates/Meeting.md' } }
    }
    const { provider } = createBridgeRuntime(ports({ parseYaml }, fakeMetaBind(parseYaml)), '0.1.0')
    const result = await provider.callTool('note_fields', { path: PATH, text: fence('meta-bind-button', yaml) })
    const body = result.content[0].text
    for (const expected of ["key 'template' is not a createNote option; Meta Bind ignores it", "key 'unknownKey' is not a button option; Meta Bind ignores it",
      'createNote cannot use a template; use templaterCreateNote with templateFile (needs the Templater plugin)',
      'creates a note in Projects (Meeting)', '0 ok, 1 warnings, 0 errors']) expect(body).toContain(expected)
  })

  it.each(['templateFile', 'templatePath'])('suggests switching actions when createNote ignores %s', async (key) => {
    const { provider } = createBridgeRuntime(ports(), '0.1.0')
    const text = [
      block('create', { type: 'createNote', fileName: 'Meeting', [key]: 'Templates/Meeting.md' }),
      block('templater', { type: 'templaterCreateNote', templateFile: 'Templates/Meeting.md' }),
    ].join('\n')
    const body = (await provider.callTool('note_fields', { path: PATH, text })).content[0].text
    expect(body).toContain("key '" + key + "' is not a createNote option")
    expect(body.match(/createNote cannot use a template/g)).toEqual(['createNote cannot use a template'])
    expect(body).toContain('1 ok, 1 warnings, 0 errors.')
  })

  it('reports a non-string bind-target cause and an unknown action without failing the call', async () => {
    const plugin = fakeMetaBind()
    plugin.api.parseBindTarget.mockImplementation(() => {
      throw { effect: 'Bind target is invalid', cause: new Error('The target note could not be resolved') }
    })
    const { provider } = createBridgeRuntime(ports({}, plugin), '0.1.0')
    const text = [
      block('invalid', { type: 'updateMetadata', bindTarget: 'Nowhere#x', evaluate: false, value: '1' }),
      block('unknown', { type: 'futureAction' }),
      inline('INPUT[toggle:done]'),
    ].join('\n')
    const result = await provider.callTool('note_fields', { path: PATH, text })
    const body = result.content[0].text
    expect(result.isError).toBeUndefined()
    expect(body).toContain('1 ok, 1 warnings, 1 errors.')
    expect(body).toContain('L1 error button block')
    expect(body).toContain('Bind target is invalid · The target note could not be resolved')
    expect(body).toContain('L4 warning button block')
    expect(body).toContain('action type futureAction is not known to this Bridge (checked with Meta Bind 1.5.x)')
    expect(body).toContain('L7 ok INPUT')
    expect(plugin.forbidden).not.toHaveBeenCalled()
  })

  it('reports JS gates and the effects of each action', async () => {
    const plugin = fakeMetaBind()
    const { provider } = createBridgeRuntime(ports({}, plugin), '0.1.0')
    const text = fence('meta-bind-button', JSON.stringify({ label: 'Test', style: 'default', actions: [
      { type: 'updateMetadata', bindTarget: 'Beta#status', evaluate: true, value: 'x + 1', extra: 2 },
      { type: 'inlineJS', code: 'doStuff()' }, { type: 'js', file: 'Code/do.js' },
      { type: 'open', link: '[[Beta]]' }, { type: 'command', command: 'some:command' },
      { type: 'runTemplaterFile', templateFile: 'Templates/Test.md' }, { type: 'replaceSelf', replacement: 'x' },
      { type: 'input', str: 'Hi' }, { type: 'sleep', ms: 50 },
    ] }))
    const call = () => provider.callTool('note_fields', { path: PATH, text })
    const off = await call()
    expect(off._meta?.[META_EVIDENCE_PATHS]).toEqual([PATH, OTHER])
    const details = off.content[0].text
    for (const expected of [
      "key 'extra' is not an updateMetadata option; Meta Bind ignores it", '(inlineJS): does nothing while Meta Bind JavaScript is off',
      'opens [[Beta]] (Projects/Beta.md)', 'runs a command some:command', 'runs Templater Templates/Test.md',
      'changes Projects/Alpha.md', 'types text "Hi"', 'waits 50 ms',
    ]) expect(details).toContain(expected)
    plugin.settings.enableJs = true
    const on = (await call()).content[0].text
    expect(on).toContain('runs JavaScript (needs JS Engine) and changes Projects/Beta.md')
    expect(on).toContain('(inlineJS): runs JavaScript')
    expect(plugin.forbidden).not.toHaveBeenCalled()
  })

  it('resolves templates before the latest same-note definition, including on later pages', async () => {
    const plugin = fakeMetaBind()
    plugin.settings.buttonTemplates = [{ id: 'shared' }]
    const action = { type: 'sleep', ms: 1 }
    const text = [block('shared', action), block('local', action), block('local', action), inline('BUTTON[shared, local, absent]'), inline('BUTTON[]')].join('\n')
    const { provider } = createBridgeRuntime(ports({ readNote: async () => text }, plugin), '0.1.0')
    const all = (await provider.callTool('note_fields', { path: PATH, text })).content[0].text
    expect(all).toContain('Meta Bind fails to register this button (a button template has the same id)')
    expect(all).toContain('the later block replaces the earlier')
    expect(all).toContain('No referenced button IDs.')
    const page = (await provider.callTool('note_fields', { path: PATH, text, from_line: 10 })).content[0].text
    expect(page).toContain('"shared" → Meta Bind settings buttonTemplates')
    expect(page).toContain('"local" → button block on L7 in this text.')
    expect(page).toContain('"absent": Meta Bind shows \'Button ID not Found\'')
    expect(page).toContain('5 Meta Bind declarations (whole text) — 2 ok, 1 warnings, 2 errors.')
    expect(page).toContain('L10 error BUTTON')
    expect(page).toContain('Fix the lines marked warning or error (lines 1, 7, 10)')
    expect(page).not.toContain('label')
    const note = (await provider.callTool('note_fields', { path: PATH })).content[0].text
    expect(note).toContain('"local" → button block on L7 in this note.')
  })
})
