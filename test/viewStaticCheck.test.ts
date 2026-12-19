import { describe, expect, it } from 'vitest'
import { viewStaticCheck } from '../src/metabind/viewStaticCheck'
import { createBridgeRuntime } from '../src/provider/provider'
import { fakeMetaBind, inline, PATH, ports } from './fakeMetaBind'

type Node = { type: string; name?: string; op?: string; fn?: Node; start?: Node; forEach: (cb: (child: Node, path: string) => void) => void }
const node = (type: string, children: Record<string, Node> = {}, extra: Partial<Node> = {}): Node => ({
  type, ...extra, forEach: (cb) => Object.entries(children).forEach(([path, child]) => cb(child, path)),
})
const sym = (name: string) => node('SymbolNode', {}, { name })
const fn = (name: string, ...args: Node[]) => {
  const f = sym(name)
  return node('FunctionNode', { fn: f, ...Object.fromEntries(args.map((arg, i) => [`args[${i}]`, arg])) }, { fn: f })
}
const namespace = Object.assign(Object.create({ toString: () => 0 }), { round: () => 0, filter: { rawArgs: true } })
const math = (root: Node) => ({ parse: () => root, expression: { mathWithTransform: namespace }, Unit: { isValuelessUnit: (name: string) => ['link', 'chain', 'in', 'cm'].includes(name) } })
const check = (root: Node, source = 'VIEW[x]') => viewStaticCheck(math(root), ['x'], source)

describe('VIEW static check', () => {
  it.each(['progressBar', 'today', 'Unit', 'toString'])('reports undefined symbol %s', (name) => {
    expect(check(sym(name))?.effect).toBe(`Meta Bind shows 'Undefined symbol ${name}'`)
  })
  it.each(['link', 'day', 'isNumber'])('reports undefined function %s', (name) => {
    expect(check(fn(name, sym('MB_VAR_0')))?.effect).toBe(`Meta Bind shows 'Undefined function ${name}'`)
  })
  it('reports range types and suggests the original expression', () => {
    const start = sym('link')
    const root = node('RangeNode', { start, end: sym('MB_VAR_0') }, { start })
    expect(check(root, 'VIEW[link:{owner}]')).toMatchObject({ effect: 'Meta Bind reads this as a range and shows an error', cause: expect.stringContaining('VIEW[{owner}][link]') })
  })
  it('reports a range that starts with an input type name even when the name is a function', () => {
    const start = sym('number')
    const root = node('RangeNode', { start, end: sym('MB_VAR_0') }, { start })
    const ns = Object.assign(Object.create(null), { number: () => 0 })
    const port = { ...math(root), expression: { mathWithTransform: ns } }
    expect(viewStaticCheck(port, ['x'], 'VIEW[number:{budget}]')).toMatchObject({
      effect: 'Meta Bind reads this as a range and shows an error', cause: expect.stringContaining('is an input field type'),
    })
  })
  it('skips conditional branches, short circuit operands, raw arguments and index end', () => {
    const conditional = node('ConditionalNode', { condition: sym('MB_VAR_0'), trueExpr: sym('today'), falseExpr: sym('today') })
    const op = (name: string) => node('OperatorNode', { 'args[0]': sym('MB_VAR_0'), 'args[1]': sym('today') }, { op: name })
    const index = node('IndexNode', { 'dimensions[0]': node('RangeNode', { start: sym('MB_VAR_0'), end: sym('end') }) })
    for (const root of [conditional, op('and'), op('or'), fn('filter', sym('x')), index, sym('chain'), fn('round', sym('MB_VAR_0'), sym('MB_VAR_1'))]) expect(check(root)).toBeUndefined()
  })
  it('reports parse failures and skips assignment symbol checks', () => {
    expect(viewStaticCheck({ parse: () => { throw new Error('bad') } }, ['x'], 'VIEW[x]')?.effect).toContain('bad')
    expect(check(node('AssignmentNode', { value: sym('today') }))).toBeUndefined()
  })
  it('builds the Meta Bind expression without evaluating it', () => {
    const seen: string[] = []
    const port = { ...math(sym('MB_VAR_0')), parse: (expression: string) => { seen.push(expression); return sym('MB_VAR_0') } }
    const binding = { target: { storageType: 'frontmatter', storagePath: PATH, storageProp: { path: [] } }, value: 1 }
    expect(viewStaticCheck(port, ['round(', binding, ' / ', binding, ' * 100)'], 'VIEW[x]')).toBeUndefined()
    expect(seen).toEqual(['round(MB_VAR_0 / MB_VAR_1 * 100)'])
  })
  it('surfaces errors in note_fields', async () => {
    const plugin = fakeMetaBind()
    Object.assign(plugin.api.mb, { math: math(sym('today')) })
    const { provider } = createBridgeRuntime(ports({}, plugin), '1')
    const result = await provider.callTool('note_fields', { path: PATH, text: inline('VIEW[{spent} - today]') })
    expect(result.content[0].text).toContain('L1 error VIEW')
    expect(result.content[0].text).toContain('Fix the lines marked warning or error (lines 1)')
  })
})
