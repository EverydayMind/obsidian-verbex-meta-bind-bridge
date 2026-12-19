import { describe, expect, it } from 'vitest'
import { createBridgeRuntime } from '../src/provider/provider'
import { fakeMetaBind, inline, OTHER, PATH, ports } from './fakeMetaBind'

const run = async (view: string, values: Record<string, unknown> = {}, nullAsEmpty = false) => {
  const plugin = fakeMetaBind()
  plugin.settings.viewFieldDisplayNullAsEmpty = nullAsEmpty
  const provider = createBridgeRuntime(ports({ frontmatter: (path) => path === OTHER ? { owner: '[[X]]', a: 'bad' } : values }, plugin), '0.1.0').provider
  return (await provider.callTool('note_fields', { path: PATH, text: inline(view) })).content[0].text
}
describe('math VIEW display', () => {
  it('handles temporary values, parentheses and missing arithmetic', async () => {
    for (const view of ['VIEW[{memory^demo}]', 'VIEW[{memory^demo} + 1]']) expect(await run(view)).toContain('temporary storage values are not read ({memory^demo})')
    expect(await run('VIEW[((( {owner} )))]', { owner: 'yes' })).toContain('Display: yes')
    expect(await run('VIEW[({a}) + ({b})]', { a: 2, b: 3 })).toContain('Display: 5')
    expect(await run('VIEW[{missing} + {missing}]')).toContain('{missing} has no value; Meta Bind passes an empty value')
    expect(await run('VIEW[{a} + {b}]')).toContain('{a}, {b} have no value; Meta Bind passes empty values')
    expect(await run('VIEW[{progress} % {missing}]', { progress: 60 })).toContain('Display: 60 ({missing} has no value')
  })
  it('normalizes null, quotes whitespace and truncates display and warnings', async () => {
    for (const value of ['null', 'NULL']) {
      expect(await run('VIEW[{a}]', { a: value }, true)).toContain('Display: (empty)')
      expect(await run('VIEW[{a}]', { a: value })).toContain('Display: null')
    }
    expect(await run('VIEW[{a}]', { a: ' 70 ' })).toContain('Display: " 70 "')
    expect(await run('VIEW[{a}]', { a: 'a\nb' })).toContain('Display: "a\\nb"')
    expect(await run('VIEW[{a}]', { a: 'x'.repeat(201) })).toContain('… (201 characters; cut)')
    expect(await run('VIEW[{a} + 1]', { a: 'x'.repeat(201) })).toContain('value cut at 200 characters')
    expect(await run('VIEW[{a} + 1]', { a: 'a\nb' })).toContain('Cannot convert "a\\nb" to a number')
    expect(await run('VIEW[{a} + 1]', { a: 'say "hi"' })).toContain('Cannot convert "say "hi"" to a number')
    expect(await run('VIEW[{a}]', { a: ` ${'x'.repeat(210)}` })).toMatch(/Display: " x{199}…" \(211 characters; cut\)/)
  })
  it('reports links, dates, errors and unsupported functions', async () => {
    expect(await run('VIEW[{a}]', { a: '[text](https://example.com)' })).toContain('shown as plain text')
    expect(await run('VIEW[{a}]', { a: 'Lead: [[X]]' })).not.toContain('shown as plain text')
    expect(await run('VIEW[{Beta#owner}]')).toContain('VIEW[{Beta#owner}][link]')
    expect(await run('VIEW[{Beta#a} + 1]')).toContain('{a} in Projects/Beta.md holds text')
    expect(await run('VIEW[{due} - {missing}]', { due: '2026-12-15' })).toContain('date properties are text in math')
    for (const view of ['VIEW[round(1,2,3)]', 'VIEW[min()]', 'VIEW[sqrt({neg})]']) expect(await run(view, { neg: -1 })).toContain('Display: not computed:')
    const error = await run('VIEW[{owner} + 1]', { owner: 'bad' })
    expect(error).toContain('0 ok, 1 warnings, 0 errors')
    expect(error).toContain('Fix the lines marked warning or error (lines 1)')
    const loop = await run('VIEW[{owner} + 1][math:owner]', { owner: 'bad' })
    expect(loop).not.toContain('shows an error box here')
    expect(loop).not.toContain('Display:')
    expect(await run('VIEW[{owner} + 1]%', { owner: 'bad' })).toContain('Inside the declaration: With the stored values')
  })
})
