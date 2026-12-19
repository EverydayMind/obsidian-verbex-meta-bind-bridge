import { describe, expect, it } from 'vitest'
import { createBridgeRuntime } from '../src/provider/provider'
import { fence, inline, PATH, ports } from './fakeMetaBind'

const check = async (text: string) => (await createBridgeRuntime(ports(), '1').provider.callTool('note_fields', { path: PATH, text })).content[0].text

describe('write dependency loops', () => {
  it.each(['VIEW[{owner}][link:owner]', 'VIEW[{progress} + 1][math:progress]', 'VIEW[{a}][text:a.b]', 'VIEW[{a.b} + 1][math:a]', 'VIEW[{a[0]} + 1][math:a[1]]'])('detects %s', async (source) => {
    const result = await check(inline(source))
    expect(result).toContain('dependency loop')
    expect(result).not.toContain('Display:')
  })
  it('detects JS view loops', async () => {
    expect(await check(fence('meta-bind-js-view', '{done} as d\nsave to {done}\n---\nreturn d'))).toContain('This JS view reads {done} and saves its result to done')
  })
  it.each(['VIEW[{n} * 2][math:m]', 'VIEW[{Beta#progress}][math:progress]'])('does not report a loop for %s', async (source) => {
    expect(await check(inline(source))).not.toContain('dependency loop')
  })
  it('chooses shortest cycles in a larger component', async () => {
    const result = await check(['VIEW[{y}][math:x]', 'VIEW[{y}][math:x]', 'VIEW[{x}][math:y]'].map(inline).join('\n'))
    expect(result).toContain('L1 and L3 write each other')
    expect(result).toContain('L2 and L3 write each other')
    expect(result).toContain('L3 and L1 write each other')
    expect(result).toContain('Fix the lines marked warning or error (lines 1, 2, 3)')
  })
  it('reports a three-field cycle and ignores input fields', async () => {
    const result = await check(['VIEW[{y}][math:x]', 'VIEW[{z}][math:y]', 'VIEW[{x}][math:z]'].map(inline).join('\n'))
    expect(result).toContain("L1, L3 and L2 write each other's inputs (x → z → y → x)")
    expect(await check([inline('INPUT[number:x]'), inline('VIEW[{x}][math:y]')].join('\n'))).not.toContain('dependency loop')
    expect(await check(inline('VIEW[{n} * 2][math:m]'))).toContain('whenever a note containing it is shown and the result differs from the stored value')
  })
  it('finds earlier writers without reporting them', async () => {
    const markdown = [...Array(4).fill(''), inline('VIEW[{y}][math:x]'), ...Array(44).fill(''), inline('VIEW[{x}][math:y]')].join('\n')
    const result = await createBridgeRuntime(ports({ readNote: async () => markdown }), '1').provider.callTool('note_fields', { path: PATH, from_line: 20 })
    expect(result.content[0].text).toContain('L50 and L5 write each other')
    expect(result.content[0].text).not.toContain('L5 error VIEW')
  })
})
