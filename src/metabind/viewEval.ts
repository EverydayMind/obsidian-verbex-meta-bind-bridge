import type { BindTarget } from './parse'

export type ViewPart = string | { target: BindTarget; value: unknown }
type Ref = Exclude<ViewPart, string>
type MathResult = { code: 'VALUE'; text: string; empty?: BindTarget[] } | { code: 'UNSUPPORTED_EXPRESSION'; text: string } | { code: 'UNBALANCED_DELIMITERS'; text: string } | { code: 'CONVERSION_ERROR'; text: string; target: BindTarget; value: string } | { code: 'COLLECTION'; text: string; target: BindTarget; kind: 'list' | 'object' }
type Token = { kind: 'number'; value: number } | { kind: 'symbol' | 'name'; value: string } | { kind: 'ref'; value: Ref }
type Node = { kind: 'literal'; value: number } | { kind: 'ref'; value: Ref } | { kind: 'op'; name: string; args: Node[] }
const NUMBER = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/
const TOKEN = new RegExp(`\\s+|(${NUMBER.source})|([a-zA-Z_][a-zA-Z_0-9]*)|([+*/%^(),-])`, 'gy')
class UnsupportedExpression extends Error {}
class EvaluationFailure extends Error {
  constructor(readonly result: Extract<MathResult, { code: 'COLLECTION' | 'CONVERSION_ERROR' }>) { super(result.code) }
}
const unsupported = (detail: string): never => { throw new UnsupportedExpression(detail) }
function tokenize(source: string, tokens: Token[]): void {
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < source.length) {
    const cursor = TOKEN.lastIndex
    const match = TOKEN.exec(source)
    if (!match) return unsupported(`unsupported symbol "${source[cursor]}"`)
    if (match[1]) tokens.push({ kind: 'number', value: Number(match[1]) })
    if (match[2]) tokens.push({ kind: 'name', value: match[2] })
    if (match[3]) tokens.push({ kind: 'symbol', value: match[3] })
  }
}
function round(value: number, digits = 0): number {
  if (!Number.isInteger(digits) || digits < 0 || digits > 15) return unsupported('round precision outside 0-15')
  if (!Number.isFinite(value)) return value
  const [mantissa, exponent = '0'] = Math.abs(value).toString().split('e')
  const shifted = Number(`${mantissa}e${Number(exponent) + digits}`)
  if (!Number.isFinite(shifted)) return value
  const [rounded, roundedExponent = '0'] = Math.round(shifted).toString().split('e')
  return Math.sign(value) * Number(`${rounded}e${Number(roundedExponent) - digits}`)
}
class Calculator {
  private cursor = 0
  constructor(private tokens: Token[]) {}
  parse(): Node {
    const node = this.sum(0)
    const trailing = this.tokens[this.cursor]
    if (trailing) return unsupported(`unsupported syntax near ${trailing.kind === 'ref' ? 'reference' : trailing.value}`)
    return node
  }
  private consume(symbol: string): boolean {
    const token = this.tokens[this.cursor]
    if (token?.kind !== 'symbol' || token.value !== symbol) return false
    this.cursor++
    return true
  }
  private sum(depth: number): Node {
    let value = this.product(depth)
    for (;;) {
      if (this.consume('+')) value = { kind: 'op', name: '+', args: [value, this.product(depth)] }
      else if (this.consume('-')) value = { kind: 'op', name: '-', args: [value, this.product(depth)] }
      else return value
    }
  }
  private product(depth: number): Node {
    let value = this.unary(depth)
    for (;;) {
      if (this.consume('*')) value = { kind: 'op', name: '*', args: [value, this.unary(depth)] }
      else if (this.consume('/')) value = { kind: 'op', name: '/', args: [value, this.unary(depth)] }
      else if (this.consume('%')) value = { kind: 'op', name: '%', args: [value, this.unary(depth)] }
      else return value
    }
  }
  private unary(depth: number): Node {
    if (depth > 128) return unsupported('an expression nested too deeply')
    if (this.consume('-')) return { kind: 'op', name: 'neg', args: [this.unary(depth + 1)] }
    const value = this.primary(depth)
    return this.consume('^') ? { kind: 'op', name: '^', args: [value, this.unary(depth + 1)] } : value
  }
  private primary(depth: number): Node {
    if (this.consume('(')) {
      const value = this.sum(depth + 1)
      if (!this.consume(')')) return unsupported('unmatched parentheses')
      return value
    }
    const token = this.tokens[this.cursor++]
    if (token?.kind === 'number') return { kind: 'literal', value: token.value }
    if (token?.kind === 'ref') return { kind: 'ref', value: token.value }
    if (token?.kind === 'name') {
      if (!this.consume('(')) return unsupported(`identifier ${token.value}`)
      const args: Node[] = []
      if (!this.consume(')')) {
        do { args.push(this.sum(depth + 1)) } while (this.consume(','))
        if (!this.consume(')')) return unsupported('unmatched function parentheses')
      }
      if (!['round', 'floor', 'ceil', 'abs', 'sqrt', 'min', 'max'].includes(token.value)) return unsupported(`function ${token.value}`)
      if (token.value === 'round' ? args.length < 1 || args.length > 2 : ['min', 'max'].includes(token.value) ? args.length < 1 : args.length !== 1) return unsupported(`unsupported arguments to ${token.value}`)
      return { kind: 'op', name: token.value, args }
    }
    return unsupported('an incomplete or unsupported expression')
  }
}
export function balancedDelimiters(parts: ViewPart[]): boolean {
  const source = parts.map((part) => typeof part === 'string' ? part : '0').join('')
  const expected: string[] = []
  for (const [token] of source.matchAll(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[()[\]]/g)) {
    if (token === '(' || token === '[') expected.push(token === '(' ? ')' : ']')
    if ((token === ')' || token === ']') && expected.pop() !== token) return false
  }
  return expected.length === 0
}
export const unbalancedParenthesesError = 'Meta Bind shows an error for this expression: unbalanced parentheses'
export function evaluateMath(parts: ViewPart[]): MathResult {
  if (!balancedDelimiters(parts)) return { code: 'UNBALANCED_DELIMITERS', text: unbalancedParenthesesError }
  try {
    const tokens: Token[] = []
    for (const part of parts) {
      if (typeof part === 'string') tokenize(part, tokens)
      else tokens.push({ kind: 'ref', value: part })
    }
    if (tokens.length > 4096) return unsupported('too many expression tokens')
    const tree = new Calculator(tokens).parse()
    const empty: BindTarget[] = []
    const evaluate = (node: Node): number | Ref => {
      if (node.kind === 'literal') return node.value
      if (node.kind === 'ref') return node.value
      const values = node.args.map(evaluate)
      for (const item of values) if (typeof item !== 'number' && item.value !== null && typeof item.value === 'object') throw new EvaluationFailure({ code: 'COLLECTION', text: '', target: item.target, kind: Array.isArray(item.value) ? 'list' : 'object' })
      const nums = values.map((item) => {
        if (typeof item === 'number') return item
        const raw = item.value ?? ''
        if (raw === '' && !empty.some((target) => JSON.stringify(target) === JSON.stringify(item.target))) empty.push(item.target)
        const number = typeof raw === 'number' ? raw : Number(raw)
        if (typeof raw !== 'number' && Number.isNaN(number)) throw new EvaluationFailure({ code: 'CONVERSION_ERROR', text: '', target: item.target, value: typeof raw === 'string' ? raw : '' })
        return number
      })
      const [a, b] = nums
      switch (node.name) {
        case '+': return a + b
        case '-': return a - b
        case '*': return a * b
        case '/': return a / b
        case '%': { const rem = a % b; return b === 0 ? a : rem && Math.sign(rem) !== Math.sign(b) ? rem + b : rem }
        case '^': { const power = a ** b; return Number.isNaN(power) && a < 0 ? unsupported('a complex power') : power }
        case 'neg': return -a
        case 'round': return round(a, b)
        case 'floor': return Math.floor(a)
        case 'ceil': return Math.ceil(a)
        case 'abs': return Math.abs(a)
        case 'sqrt': return a < 0 ? unsupported('a complex square root') : Math.sqrt(a)
        case 'min': return Math.min(...nums)
        case 'max': return Math.max(...nums)
        default: return unsupported(`function ${node.name}`)
      }
    }
    const result = evaluate(tree)
    if (typeof result !== 'number') return unsupported('a standalone reference')
    return empty.length ? { code: 'VALUE', text: String(result), empty } : { code: 'VALUE', text: String(result) }
  } catch (error) {
    if (error instanceof UnsupportedExpression) return { code: 'UNSUPPORTED_EXPRESSION', text: `not computed: uses ${error.message} (outside what this Bridge evaluates)` }
    if (error instanceof EvaluationFailure) return error.result
    throw error
  }
}
function stringify(value: unknown, nullAsEmpty: boolean): string {
  if (value == null) return nullAsEmpty ? '' : 'null'
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'function') return '<function>'
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  return typeof value === 'symbol' ? value.toString() : ''
}
export function evaluateText(parts: ViewPart[], nullAsEmpty: boolean): string {
  return parts.map((part) => {
    if (typeof part === 'string') return part
    return Array.isArray(part.value)
      ? part.value.map((item: unknown) => stringify(item, nullAsEmpty)).filter((text) => text !== '').join(', ')
      : stringify(part.value, nullAsEmpty)
  }).join('')
}
