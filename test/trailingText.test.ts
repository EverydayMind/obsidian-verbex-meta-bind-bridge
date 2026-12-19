import { describe, expect, it } from 'vitest'
import { createBridgeRuntime } from '../src/provider/provider'
import { fakeMetaBind, fence, inline, PATH, ports } from './fakeMetaBind'
import { transferTrailingDiagnostics } from '../src/metabind/trailingText'

const check = async (text: string) => (await createBridgeRuntime(ports(), '1').provider.callTool('note_fields', { path: PATH, text })).content[0].text

describe('trailing text', () => {
  it('reports errors found inside the declaration', async () => {
    const plugin = fakeMetaBind()
    const symbol = { type: 'SymbolNode', name: 'date_diff', forEach: () => {} }
    const root = { type: 'FunctionNode', fn: symbol, forEach: (cb: (child: unknown, path: string) => void) => cb(symbol, 'fn') }
    Object.assign(plugin.api.mb, { math: { parse: () => root, expression: { mathWithTransform: {} }, Unit: { isValuelessUnit: () => false } } })
    const result = await createBridgeRuntime(ports({}, plugin), '1').provider.callTool('note_fields', { path: PATH, text: inline('VIEW[date_diff({due}, now)] days') })
    expect(result.content[0].text).toContain("Inside the declaration: Meta Bind shows 'Undefined function date_diff'")
  })
  it.each(['VIEW[{spent}][math:b]%', 'INPUT[number:spent] won', 'VIEW[{spent}] [text]%', 'VIEW[{spent}][text][unit] suffix', 'VIEW[ suffix'])('keeps only the trailing error when no inner diagnostic exists: %s', async (source) => {
    expect(await check(inline(source))).not.toContain('Inside the declaration:')
  })
  it('preserves parser causes', async () => {
    const result = await check(inline('INPUT[toogle:done] won'))
    expect(result).toContain('Inside the declaration:')
    expect(result).toContain('Unknown field kind')
  })
  it('works in blocks and combines loop diagnostics', async () => {
    expect(await check(fence('meta-bind', 'INPUT[toogle:done] won'))).toContain('Inside the declaration:')
    const result = await check(inline('VIEW[{owner}][link:owner] suffix'))
    expect(result).toContain('The declaration must end with ]')
    expect(result).toContain('dependency loop')
  })
  it('does not transfer diagnostics or evidence beyond the evidence limit', () => {
    const evidence = new Set(Array.from({ length: 150 }, (_, i) => `note${i}`))
    const add = (path: string) => { evidence.add(path) }
    expect(transferTrailingDiagnostics([{ level: 'error', effect: 'error' }], new Set(['new']), evidence, 150, add)).toEqual([])
    expect(evidence.size).toBe(150)
  })
})
