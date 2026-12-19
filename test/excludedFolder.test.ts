import { describe, expect, it } from 'vitest'
import { inspectNote, noteFields } from '../src/metabind/noteFields'
import { resolveMetaBind } from '../src/provider/capabilities'
import { fakeMetaBind, fence, inline, PATH, ports } from './fakeMetaBind'

const excluded = 'templates/Alpha.md'
const warning = 'Meta Bind does not show this field here:'
const button = fence('meta-bind-button', JSON.stringify({ id: 'go', label: 'Go', style: 'default', hidden: false, action: { type: 'sleep', ms: 1 } }))
const math = { parse: (expression: string) => { if (expression.includes('(')) throw new Error('Unbalanced parentheses'); return { type: 'ConstantNode', forEach() {} } } }
async function check(text: string, path = excluded, mathPort: unknown = math) {
  const plugin = fakeMetaBind()
  const bridge = ports({ frontmatter: () => ({ done: true, spent: 4, x: 1, y: 2, status: 'bad' }), pluginLoaded: () => ({ version: '1' }) }, plugin)
  const resolved = resolveMetaBind({ state: 'ready', plugin }, 'note_fields')
  if (!resolved.ok) throw new Error('Fake parser unavailable')
  const args = { path, text }
  return { inspection: await inspectNote(bridge, resolved.parser, resolved.settings, args, undefined, undefined, mathPort), result: await noteFields(bridge, resolved.parser, resolved.settings, args, undefined, mathPort) }
}

describe('excluded folders', () => {
  it.each([
    inline('INPUT[toggle:done]'), inline('VIEW[{spent}][text]'), inline('VIEW[{spent}][math:total]'),
    inline('BUTTON[go]'), fence('meta-bind', 'INPUT[toggle:done]'), fence('meta-bind', 'VIEW[{spent}][math:total]'),
  ])('suppresses rendering facts for %s', async (field) => {
    const { inspection } = await check([field, button].join('\n'))
    const entry = inspection.entries[0]
    expect(entry.diagnostics[0].effect).toContain(warning)
    expect(entry.excludeFromFix).toBe(true)
    expect(entry.facts.join('\n')).not.toMatch(/Display|writes its result|→ button block/)
    if (entry.declaration.kind !== 'BUTTON') expect(entry.facts.join('\n')).toMatch(/stored value/)
    expect(entry.runsOnRender).not.toBe(true)
  })
  it('keeps declaration and expression errors in draft problems', async () => {
    const { inspection, result } = await check([inline('INPUT[toogle:done]'), inline('VIEW[({spent}][math]')].join('\n'))
    for (const entry of inspection.entries) {
      expect(entry.diagnostics[0].effect).toContain('The problems below are what Meta Bind would show outside an excluded folder.')
      expect(entry.diagnostics.some(d => d.level === 'error')).toBe(true)
      expect(entry.excludeFromFix).not.toBe(true)
    }
    expect(result.text).toContain('lines 1, 2')
    expect(result.text).toContain('Unbalanced parentheses')
  })
  it('keeps unbalanced parentheses in draft problems without Meta Bind math', async () => {
    const { inspection, result } = await check(inline('VIEW[({spent}][math]'), excluded, null)
    expect(inspection.entries[0].diagnostics[0].effect).toContain('The problems below are what Meta Bind would show outside an excluded folder.')
    expect(inspection.entries[0].diagnostics).toContainEqual({ level: 'error', effect: 'Meta Bind shows an error for this expression: unbalanced parentheses' })
    expect(inspection.entries[0].facts.join('\n')).not.toContain('Display')
    expect(inspection.entries[0].excludeFromFix).not.toBe(true)
    expect(result.text).toContain('lines 1)')
    expect(result.text).toContain('Meta Bind shows an error for this expression: unbalanced parentheses')
  })
  it('suppresses value-specific diagnostics only in excluded notes', async () => {
    const text = [inline('INPUT[inlineSelect(option(a)):status]'), inline('VIEW[{status} + 1]')].join('\n')
    const inside = (await check(text)).result.text
    const outside = (await check(text, PATH)).result.text
    for (const phrase of ['Meta Bind shows no option selected.', 'With the stored values Meta Bind shows an error box here']) {
      expect(inside).not.toContain(phrase)
      expect(outside).toContain(phrase)
    }
  })
  it('omits excluded view writers while retaining JS writers', async () => {
    const views = [inline('VIEW[{y}][math:x]'), inline('VIEW[{x}][math:y]')].join('\n')
    expect((await check(views)).result.text).not.toContain('dependency loop')
    expect((await check(views, PATH)).result.text).toContain('dependency loop')
    const js = fence('meta-bind-js-view', '{done} as d\nsave to {done}\n---\nreturn d')
    expect((await check(js)).result.text).toContain('dependency loop')
  })
  it('keeps button blocks and JS views unchanged except for the hidden button warning and paths', async () => {
    const js = fence('meta-bind-js-view', '{done} as d\nsave to {spent}\n---\nreturn d')
    const a = (await check([button, js].join('\n'))).inspection.entries
    const b = (await check([button, js].join('\n'), PATH)).inspection.entries
    expect(JSON.stringify(a).replaceAll(excluded, PATH)).toBe(JSON.stringify(b))
    const hidden = button.replace('"hidden":false', '"hidden":true')
    expect((await check(hidden)).result.text).toContain('this note is in a Meta Bind excluded folder')
  })
  it('warns for resolved embeds only and reports the header', async () => {
    const { inspection, result } = await check([fence('meta-bind-embed', '[[Beta]]'), fence('meta-bind-embed', '[[Missing]]')].join('\n'))
    expect(inspection.entries[0].diagnostics[0].effect).toContain('Meta Bind shows the embedded note here')
    expect(inspection.entries[0].excludeFromFix).toBe(true)
    expect(inspection.entries[1].diagnostics).toHaveLength(1)
    expect(inspection.entries[1].diagnostics[0].level).toBe('error')
    expect(result.text).toContain('Meta Bind does not show inline fields, inline buttons or meta-bind blocks in this folder (excluded folders setting), including those inside embeds; button blocks, JS views and embeds still render.')
  })
})
