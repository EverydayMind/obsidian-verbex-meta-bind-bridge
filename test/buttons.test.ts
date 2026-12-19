import { describe, expect, it, vi } from 'vitest'
import { createBridgeRuntime } from '../src/provider/provider'
import { META_EVIDENCE_PATHS } from '../src/provider/protocol'
import { fakeMetaBind, fence, inline, OTHER, PATH, ports, target } from './fakeMetaBind'

const block = (id: string | undefined, action: object, hidden?: boolean) =>
  fence('meta-bind-button', JSON.stringify({ id, label: 'Test', style: 'default', action, hidden }))
const sleep = { type: 'sleep', ms: 1 }
const hiddenBlock = block('go', sleep, true)
const unreferenced = 'warning: hidden: true and no `BUTTON[go]` line in this note shows it, so the button is not visible · add go to a BUTTON[...] line, or remove hidden'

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
    expect(body).toContain('0 ok, 2 warnings, 0 errors.')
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
    expect(all).toContain('L11 error BUTTON BUTTON[]')
    const page = (await provider.callTool('note_fields', { path: PATH, text, from_line: 10 })).content[0].text
    expect(page).toContain('"shared" → Meta Bind settings buttonTemplates')
    expect(page).toContain('"local" → button block on L7 in this text.')
    expect(page).toContain('"absent": Meta Bind shows \'Button ID not Found\'')
    expect(page).toContain('5 Meta Bind declarations (whole text) — 1 ok, 1 warnings, 3 errors.')
    expect(page).toContain('L10 error BUTTON')
    expect(page).toContain('Fix the lines marked warning or error (lines 1, 7, 10, 11)')
    expect(page).not.toContain('label')
    const note = (await provider.callTool('note_fields', { path: PATH })).content[0].text
    expect(note).toContain('"local" → button block on L7 in this note.')
  })

  it('warns on the earlier hidden block even when its id is referenced', async () => {
    const text = [hiddenBlock, block('go', sleep, false), inline('BUTTON[go]')].join('\n')
    const { provider } = createBridgeRuntime(ports({ readNote: async () => text }), '0.1.0')
    const result = await provider.callTool('note_fields', { path: PATH })
    const body = result.content[0].text
    expect(body).toContain('1 ok, 2 warnings, 0 errors.')
    expect(body).toContain('L1 warning button block')
    expect(body).toContain('warning: hidden: true and a later block with the same id replaces it, so this button is never shown · use a different id, or remove this block')
    expect(body).toContain('L4 warning button block')
    expect(body).toContain('"go" → button block on L4 in this note.')
  })

  it.each([inline('BUTTON[go]'), fence('meta-bind', 'BUTTON[go]')])('counts a rendered reference from %s', async (reference) => {
    const { provider } = createBridgeRuntime(ports({ readNote: async () => `${reference}\n${hiddenBlock}` }), '0.1.0')
    const result = await provider.callTool('note_fields', { path: PATH })
    expect(result.content[0].text).toContain('2 ok, 0 warnings, 0 errors.')
  })

  it('reports unreferenced and idless hidden blocks in the draft status and next step', async () => {
    const { provider } = createBridgeRuntime(ports(), '0.1.0')
    const text = [hiddenBlock, block(undefined, sleep, true), block('visible', sleep, false)].join('\n')
    const result = await provider.callTool('note_fields', { path: PATH, text })
    const body = result.content[0].text
    expect(body).toContain('1 ok, 2 warnings, 0 errors.')
    expect(body).toContain('L1 warning button block')
    expect(body).toContain(unreferenced)
    expect(body).toContain('L4 warning button block')
    expect(body).toContain('warning: hidden: true without an id: nothing can show this button · add an id and a BUTTON[id] line, or remove hidden')
    expect(body).toContain('L7 ok button block')
    expect(body.split('\n').at(-1)).toContain('Fix the lines marked warning or error (lines 1, 4)')
  })

  it('combines draft and saved-note references while reporting only draft declarations', async () => {
    const readNote = vi.fn(async () => [inline('BUTTON[go]'), inline('BUTTON[unrelated]')].join('\n'))
    const { provider } = createBridgeRuntime(ports({ readNote }), '0.1.0')
    const text = [hiddenBlock, block('draft', sleep, true), inline('BUTTON[draft]')].join('\n')
    const result = await provider.callTool('note_fields', { path: PATH, text })
    expect(readNote).toHaveBeenCalledExactlyOnceWith(PATH)
    expect(result._meta?.[META_EVIDENCE_PATHS]).toEqual([PATH])
    expect(result.content[0].text).toContain('3 Meta Bind declarations (whole text) — 3 ok, 0 warnings, 0 errors.')
    expect(result.content[0].text).toContain('The text is valid for this note.')
  })

  it('counts references before from_line without adding them to the page', async () => {
    const { provider } = createBridgeRuntime(ports({ readNote: async () => `${inline('BUTTON[go]')}\n${hiddenBlock}` }), '0.1.0')
    const result = await provider.callTool('note_fields', { path: PATH, from_line: 2 })
    expect(result.content[0].text).toContain('1 Meta Bind declarations — 1 ok, 0 warnings, 0 errors.')
    expect(result.content[0].text).toContain('L2 ok button block')
    expect(result.content[0].text).not.toContain('L1 ok BUTTON')
  })

  it.each(['BUTTON[go]', `---\nexample: ${inline('BUTTON[go]')}\n---`])('ignores a non-rendering reference in %s', async (reference) => {
    const { provider } = createBridgeRuntime(ports({ readNote: async () => `${reference}\n${hiddenBlock}` }), '0.1.0')
    const result = await provider.callTool('note_fields', { path: PATH })
    expect(result.content[0].text).toContain('0 ok, 1 warnings, 1 errors.')
    expect(result.content[0].text).toContain(unreferenced)
  })

  it('keeps a template collision distinct from an unreferenced hidden button', async () => {
    const plugin = fakeMetaBind()
    plugin.settings.buttonTemplates = [{ id: 'shared' }]
    const text = [hiddenBlock, block('shared', sleep, true)].join('\n')
    const { provider } = createBridgeRuntime(ports({}, plugin), '0.1.0')
    const result = await provider.callTool('note_fields', { path: PATH, text })
    const body = result.content[0].text
    expect(body).toContain('0 ok, 1 warnings, 1 errors.')
    expect(body).toContain(unreferenced)
    expect(body).toContain('Meta Bind fails to register this button (a button template has the same id)')
    expect(body.match(/warning: hidden: true/g)).toHaveLength(1)
  })

  it('explains why a hidden button with a reference is invisible in an excluded folder', async () => {
    const text = [hiddenBlock, inline('BUTTON[go]')].join('\n')
    const { provider } = createBridgeRuntime(ports({ readNote: async () => text }), '0.1.0')
    const result = await provider.callTool('note_fields', { path: 'templates/Alpha.md' })
    const body = result.content[0].text
    expect(body).toContain('1 ok, 1 warnings, 0 errors.')
    expect(body).toContain('warning: this note is in a Meta Bind excluded folder, so BUTTON[...] lines are not rendered and this hidden button is not visible · move the note out of the excluded folder, or remove hidden')
    expect(body).not.toContain('add go to a BUTTON[...] line')
  })

  it.each([
    ['visible button', block('go', sleep, false), '1 ok, 0 warnings, 0 errors.'],
    ['referenced hidden button', [hiddenBlock, inline('BUTTON[go]')].join('\n'), '2 ok, 0 warnings, 0 errors.'],
    ['hidden button with an action error', block('invalid', { type: 'updateMetadata', bindTarget: 'Missing#x', evaluate: false, value: '1' }, true), '0 ok, 0 warnings, 1 errors.'],
    ['hidden button with a template collision', block('shared', sleep, true), '0 ok, 0 warnings, 1 errors.'],
    ['hidden button replaced by a visible block', [hiddenBlock, block('go', sleep, false)].join('\n'), '0 ok, 2 warnings, 0 errors.'],
  ])('skips the saved note for draft text with a %s', async (_scenario, text, summary) => {
    const plugin = fakeMetaBind()
    plugin.settings.buttonTemplates = [{ id: 'shared' }]
    const readNote = vi.fn(async () => { throw new Error('Could not read note') })
    const { provider } = createBridgeRuntime(ports({ readNote }, plugin), '0.1.0')
    const result = await provider.callTool('note_fields', { path: PATH, text })
    expect(readNote).not.toHaveBeenCalled()
    expect(result.isError).toBeUndefined()
    expect(result.content[0].text).toContain(summary)
  })

  it('propagates a failed saved-note read when a draft button needs a reference', async () => {
    const readNote = vi.fn(async () => { throw new Error('Could not read note') })
    const { provider } = createBridgeRuntime(ports({ readNote }), '0.1.0')
    const result = await provider.callTool('note_fields', { path: PATH, text: hiddenBlock })
    expect(readNote).toHaveBeenCalledExactlyOnceWith(PATH)
    expect(result.isError).toBe(true)
    expect(result.content[0].text).toContain('The bridge could not complete the inspection.')
  })

  it.each(['BUTTON[go,]', 'BUTTON[go] [x]'])('ignores a reference with a parser error in %s', async (reference) => {
    const { provider } = createBridgeRuntime(ports(), '0.1.0')
    const text = [inline(reference), hiddenBlock].join('\n')
    const result = await provider.callTool('note_fields', { path: PATH, text })
    const body = result.content[0].text
    expect(body).toContain('0 ok, 1 warnings, 1 errors.')
    expect(body).toContain(`L1 error BUTTON ${reference}`)
    expect(body).toContain('error: Failed to parse. Check that your syntax is correct.')
    expect(body).toContain(unreferenced)
  })

  it('ignores button IDs returned alongside a parser error', async () => {
    const plugin = fakeMetaBind()
    const parseGroup = plugin.api.mb.buttonParser.fromGroupString
    vi.spyOn(plugin.api.mb.buttonParser, 'fromGroupString').mockImplementation((source) => ({
      ...parseGroup(source), referencedButtonIds: ['go'],
    }))
    const { provider } = createBridgeRuntime(ports({}, plugin), '0.1.0')
    const text = [inline('BUTTON[go,]'), hiddenBlock].join('\n')
    const result = await provider.callTool('note_fields', { path: PATH, text })
    expect(result.content[0].text).toContain(unreferenced)
  })

  it('ignores references inside draft frontmatter with lists, continuations, comments and blank lines', async () => {
    const text = ['---', 'tags:', '  - a', 'aliases:', '- b', '# example', '', 'example: >',
      `  ${inline('BUTTON[go]')}`, '---', hiddenBlock].join('\n')
    const { provider } = createBridgeRuntime(ports(), '0.1.0')
    const result = await provider.callTool('note_fields', { path: PATH, text })
    const body = result.content[0].text
    expect(body).toContain('L9 error BUTTON')
    expect(body).toContain('Meta Bind does not render fields inside frontmatter')
    expect(body).toContain('L11 warning button block')
    expect(body).toContain(unreferenced)
  })

  it('preserves the original task dashboard report', async () => {
    const markdown = [
      "---",
      "type: 대시보드",
      "synthetic: true",
      "---",
      "# 과제 대시보드",
      "",
      "![[과제 현황.base]]",
      "",
      "## 주요 과제 한눈에",
      "",
      "- HBM 공급망 실태조사 진행률: `VIEW[{HBM 공급망 실태조사#progress}]`%",
      "- 갈륨 대체 소재 R&D 지원 집행(만원): `VIEW[{갈륨 대체 소재 R&D 지원#spent}]`",
      "- 수출통제 대응 매뉴얼 상태: `VIEW[{수출통제 대응 매뉴얼#status}][text]`",
      "",
      "## 버튼",
      "",
      "`BUTTON[new-project, archive-hbm]`",
      "",
      "```meta-bind-button",
      "label: 새 과제 만들기",
      "style: primary",
      "id: new-project",
      "hidden: true",
      "actions:",
      "  - type: createNote",
      "    folderPath: 35 과제",
      "    fileName: 새 과제",
      "    openNote: true",
      "```",
      "",
      "```meta-bind-button",
      "label: HBM 과제 보류로",
      "style: destructive",
      "id: archive-hbm",
      "hidden: true",
      "actions:",
      "  - type: updateMetadata",
      "    bindTarget: HBM 공급망 실태조사#status",
      "    evaluate: false",
      "    value: 보류",
      "```",
      "",
      "```meta-bind-button",
      "label: 진행률 기록(스크립트)",
      "style: default",
      "actions:",
      "  - type: inlineJS",
      "    code: console.log(\"progress snapshot\")",
      "```",
    ].join('\n')
    const path = '35 과제/과제 대시보드.md'
    // Return the parsed YAML objects corresponding to the real dashboard's three button blocks.
    const configs = {
      '새 과제 만들기': { style: 'primary', id: 'new-project', hidden: true, actions: [
        { type: 'createNote', folderPath: '35 과제', fileName: '새 과제', openNote: true },
      ] },
      'HBM 과제 보류로': { style: 'destructive', id: 'archive-hbm', hidden: true, actions: [
        { type: 'updateMetadata', bindTarget: 'HBM 공급망 실태조사#status', evaluate: false, value: '보류' },
      ] },
      '진행률 기록(스크립트)': { style: 'default', actions: [{ type: 'inlineJS', code: 'console.log("progress snapshot")' }] },
    }
    const parseYaml = (source: string) => {
      const label = source.split('\n', 1)[0].slice('label: '.length) as keyof typeof configs
      expect(configs).toHaveProperty(label)
      return { label, ...configs[label] }
    }
    const plugin = fakeMetaBind(parseYaml)
    const notePath = (source: string) => source.replace(/^Projects\//, '35 과제/')
    plugin.api.parseBindTarget.mockImplementation((source, origin) => {
      const binding = target(source, origin)
      return { ...binding, storagePath: notePath(binding.storagePath) }
    })
    const viewParser = plugin.api.mb.viewFieldParser
    const parseView = viewParser.fromStringAndValidate
    viewParser.fromStringAndValidate = (source, origin) => {
      const parsed = parseView(source, origin)
      return { ...parsed, templateDeclaration: parsed.templateDeclaration.map((part) =>
        typeof part === 'string' ? part : { ...part, storagePath: notePath(part.storagePath) }) }
    }
    const frontmatter = new Map<string, object>([
      ['35 과제/HBM 공급망 실태조사.md', { progress: 60 }],
      ['35 과제/갈륨 대체 소재 R&D 지원.md', { spent: 4100 }],
      ['35 과제/수출통제 대응 매뉴얼.md', { status: '진행' }],
    ])
    const { provider } = createBridgeRuntime(ports({
      noteExists: (source) => source === path, readNote: async () => markdown,
      frontmatter: (source) => frontmatter.get(source), parseYaml,
    }, plugin), '0.1.0')
    const result = await provider.callTool('note_fields', { path })
    expect(result.content[0].text).toBe([
      "\"35 과제/과제 대시보드.md\": 7 Meta Bind declarations — 6 ok, 1 warnings, 0 errors.",
      "L11 ok VIEW VIEW[{HBM 공급망 실태조사#progress}]",
      "  View type: math.",
      "  frontmatter progress in 35 과제/HBM 공급망 실태조사.md — stored value: 60",
      "  Display: 60",
      "L12 ok VIEW VIEW[{갈륨 대체 소재 R&D 지원#spent}]",
      "  View type: math.",
      "  frontmatter spent in 35 과제/갈륨 대체 소재 R&D 지원.md — stored value: 4100",
      "  Display: 4100",
      "L13 ok VIEW VIEW[{수출통제 대응 매뉴얼#status}][text]",
      "  View type: text.",
      "  frontmatter status in 35 과제/수출통제 대응 매뉴얼.md — stored value: \"진행\"",
      "  Display: 진행",
      "L17 ok BUTTON BUTTON[new-project, archive-hbm]",
      "  \"new-project\" → button block on L19 in this note.",
      "  \"archive-hbm\" → button block on L31 in this note.",
      "L19 ok button block label: 새 과제 만들기\\nstyle: primary\\nid: new-project\\nhidden: true\\nactions:\\n  - type: createNote\\n    folderPath: 35 과제\\n…",
      "  Label \"새 과제 만들기\"; id \"new-project\"; hidden true.",
      "  Action 1 (createNote): creates a note in 35 과제 (새 과제).",
      "L31 ok button block label: HBM 과제 보류로\\nstyle: destructive\\nid: archive-hbm\\nhidden: true\\nactions:\\n  - type: updateMetadata\\n    bindTarge…",
      "  Label \"HBM 과제 보류로\"; id \"archive-hbm\"; hidden true.",
      "  Action 1 (updateMetadata): changes 35 과제/HBM 공급망 실태조사.md (frontmatter status in 35 과제/HBM 공급망 실태조사.md) to \"보류\" (Meta Bind parses this literal).",
      "L43 warning button block label: 진행률 기록(스크립트)\\nstyle: default\\nactions:\\n  - type: inlineJS\\n    code: console.log(\"progress snapshot\")",
      "  warning: needs Meta Bind's JavaScript setting, which is off — this action does nothing when the button is pressed",
      "  Label \"진행률 기록(스크립트)\"; id none; hidden false.",
      "  Action 1 (inlineJS): does nothing while Meta Bind JavaScript is off.",
      "The displayed declarations include warnings or errors.",
    ].join('\n'))
    expect(result._meta?.[META_EVIDENCE_PATHS]).toEqual([path, ...frontmatter.keys()])
  })
})
