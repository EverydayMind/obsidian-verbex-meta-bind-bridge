import { propertyPath } from './values'
import type { BindTarget } from './parse'

export type ViewPart = string | { target: BindTarget; value: unknown }
type MathResult = {
  code: 'VALUE' | 'MISSING_VALUE' | 'UNSUPPORTED_EXPRESSION' | 'UNBALANCED_DELIMITERS'
  text: string
}
type Token = { kind: 'number'; value: number } | { kind: 'symbol' | 'name'; value: string }
const NUMBER = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/
const NUMERIC = new RegExp(`^[+-]?${NUMBER.source}$`)
const TOKEN = new RegExp(`\\s+|(${NUMBER.source})|([a-zA-Z_][a-zA-Z_0-9]*)|([+*/%^(),-])`, 'gy')

class UnsupportedExpression extends Error {}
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
  if (!Number.isInteger(digits) || digits < 0 || digits > 15) return unsupported('round precision outside 0–15')
  if (!Number.isFinite(value)) return value
  // Shift the decimal representation without introducing a multiplication rounding error (1.005).
  const [mantissa, exponent = '0'] = Math.abs(value).toString().split('e')
  const shifted = Number(`${mantissa}e${Number(exponent) + digits}`)
  if (!Number.isFinite(shifted)) return value
  const [rounded, roundedExponent = '0'] = Math.round(shifted).toString().split('e')
  return Math.sign(value) * Number(`${rounded}e${Number(roundedExponent) - digits}`)
}

function applyMath(name: string, args: number[]): number {
  switch (name) {
    case 'round':
      if (args.length === 1 || args.length === 2) return round(args[0], args[1])
      break
    case 'floor': if (args.length === 1) return Math.floor(args[0]); break
    case 'ceil': if (args.length === 1) return Math.ceil(args[0]); break
    case 'abs': if (args.length === 1) return Math.abs(args[0]); break
    case 'sqrt':
      if (args.length === 1) {
        if (args[0] < 0) return unsupported('a complex square root')
        return Math.sqrt(args[0])
      }
      break
    case 'min': if (args.length > 0) return Math.min(...args); break
    case 'max': if (args.length > 0) return Math.max(...args); break
    default: return unsupported(`function ${name}`)
  }
  return unsupported(`unsupported arguments to ${name}`)
}

class Calculator {
  private cursor = 0
  constructor(private tokens: Token[]) {}

  calculate(): number {
    const result = this.sum(0)
    const trailing = this.tokens[this.cursor]
    if (trailing) return unsupported(`unsupported syntax near ${trailing.value}`)
    return result
  }

  private consume(symbol: string): boolean {
    const token = this.tokens[this.cursor]
    if (token?.kind !== 'symbol' || token.value !== symbol) return false
    this.cursor++
    return true
  }

  private sum(depth: number): number {
    let value = this.product(depth)
    for (;;) {
      if (this.consume('+')) value += this.product(depth)
      else if (this.consume('-')) value -= this.product(depth)
      else return value
    }
  }

  private product(depth: number): number {
    let value = this.unary(depth)
    for (;;) {
      if (this.consume('*')) value *= this.unary(depth)
      else if (this.consume('/')) value /= this.unary(depth)
      else if (this.consume('%')) {
        const divisor = this.unary(depth)
        const remainder = value % divisor
        value = divisor === 0 ? value : remainder && Math.sign(remainder) !== Math.sign(divisor) ? remainder + divisor : remainder
      } else return value
    }
  }

  private unary(depth: number): number {
    if (depth > 128) return unsupported('an expression nested too deeply')
    if (this.consume('-')) return -this.unary(depth + 1)
    const value = this.primary(depth)
    if (!this.consume('^')) return value
    const power = value ** this.unary(depth + 1)
    if (Number.isNaN(power) && value < 0) return unsupported('a complex power')
    return power
  }

  private primary(depth: number): number {
    if (this.consume('(')) {
      const value = this.sum(depth + 1)
      if (!this.consume(')')) return unsupported('unmatched parentheses')
      return value
    }
    const token = this.tokens[this.cursor++]
    if (token?.kind === 'number') return token.value
    if (token?.kind === 'name') {
      if (!this.consume('(')) return unsupported(`identifier ${token.value}`)
      const args: number[] = []
      if (!this.consume(')')) {
        do { args.push(this.sum(depth + 1)) } while (this.consume(','))
        if (!this.consume(')')) return unsupported('unmatched function parentheses')
      }
      return applyMath(token.value, args)
    }
    return unsupported('an incomplete or unsupported expression')
  }
}

function balancedDelimiters(parts: ViewPart[]): boolean {
  // References are atomic values. Delimiters inside string literals are not syntax.
  const source = parts.map((part) => typeof part === 'string' ? part : '0').join('')
  const expected: string[] = []
  for (const [token] of source.matchAll(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[()[\]]/g)) {
    if (token === '(' || token === '[') expected.push(token === '(' ? ')' : ']')
    if ((token === ')' || token === ']') && expected.pop() !== token) return false
  }
  return expected.length === 0
}

export function evaluateMath(parts: ViewPart[]): MathResult {
  if (!balancedDelimiters(parts)) {
    return { code: 'UNBALANCED_DELIMITERS', text: 'Meta Bind shows an error for this expression: unbalanced parentheses' }
  }
  try {
    const tokens: Token[] = []
    for (const part of parts) {
      if (typeof part === 'string') {
        tokenize(part, tokens)
        continue
      }
      const text = typeof part.value === 'string' ? part.value.trim() : ''
      const value = typeof part.value === 'number' ? part.value : NUMERIC.test(text) ? Number(text) : NaN
      if (!Number.isFinite(value)) {
        const { target } = part
        const missing = part.value == null || part.value === ''
        const kind = Array.isArray(part.value) ? 'array' : typeof part.value
        let preview: string
        try { preview = JSON.stringify(part.value) ?? String(part.value) } catch { preview = '<unavailable>' }
        if (preview.length > 80) preview = `${preview.slice(0, 77)}...`
        return {
          code: 'MISSING_VALUE',
          text: missing
            ? `not computed: {${propertyPath(target)}} is not set in ${target.storagePath || target.storageType} (Meta Bind would show Infinity or an error)`
            : `not computed: {${propertyPath(target)}} in ${target.storagePath || target.storageType} is not numeric (stored ${kind}: ${preview}; Meta Bind would show Infinity or an error)`,
        }
      }
      tokens.push({ kind: 'number', value })
    }
    if (tokens.length > 4096) return unsupported('too many expression tokens')
    return { code: 'VALUE', text: `${new Calculator(tokens).calculate()}` }
  } catch (error) {
    if (!(error instanceof UnsupportedExpression)) throw error
    return { code: 'UNSUPPORTED_EXPRESSION', text: `not computed: uses ${error.message} (outside what this Bridge evaluates)` }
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
