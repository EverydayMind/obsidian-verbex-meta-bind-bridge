import { INPUT_TYPES } from './hints'
import { BLOCK_ONLY, type Diagnostic } from './parse'
import type { ViewPart } from './viewEval'

type Node = {
  type: string
  name?: string
  op?: string
  fn?: Node | string
  start?: Node
  forEach(callback: (child: Node, path: string) => void): void
}
type MathPort = {
  parse?: (expression: string) => Node
  expression?: { mathWithTransform?: Record<string, unknown> }
  Unit?: { isValuelessUnit?: (name: string) => boolean }
}

export function viewStaticCheck(math: unknown, parts: ViewPart[], source: string): Diagnostic | undefined {
  const port = math as MathPort | undefined
  if (typeof port?.parse !== 'function') return undefined
  let index = 0
  const expression = parts.map((part) => typeof part === 'string' ? part : `MB_VAR_${index++}`).join('')
  let root: Node
  try { root = port.parse(expression) } catch (error) {
    return { level: 'error', effect: `Meta Bind shows an error for this expression: ${error instanceof Error ? error.message : String(error)}` }
  }
  const namespace = port.expression?.mathWithTransform
  const unit = port.Unit?.isValuelessUnit
  if (!namespace || typeof unit !== 'function') return undefined
  let assignment = false
  const findAssignment = (node: Node) => {
    if (node.type === 'AssignmentNode' || node.type === 'FunctionAssignmentNode') assignment = true
    node.forEach(findAssignment)
  }
  findAssignment(root)
  if (assignment) return undefined
  const has = (name: string) => Object.prototype.hasOwnProperty.call(namespace, name)
  let problem: { name: string; functionName: boolean } | undefined
  const walk = (node: Node, insideIndex = false) => {
    if (problem) return
    if (node.type === 'FunctionNode' && typeof node.fn === 'object' && node.fn.type === 'SymbolNode') {
      const name = node.fn.name ?? ''
      if (!has(name)) { problem = { name, functionName: true }; return }
    } else if (node.type === 'SymbolNode') {
      const name = node.name ?? ''
      if (!/^MB_VAR_\d+$/.test(name) && !(insideIndex && name === 'end') && !has(name) && !unit.call(port.Unit, name)) {
        problem = { name, functionName: false }
      }
      return
    }
    node.forEach((child, path) => {
      if (node.type === 'ConditionalNode' && (path === 'trueExpr' || path === 'falseExpr')) return
      if (node.type === 'OperatorNode' && (node.op === 'and' || node.op === 'or') && path === 'args[1]') return
      if (node.type === 'FunctionNode') {
        if (path === 'fn' && typeof node.fn === 'object' && node.fn.type === 'SymbolNode') return
        const name = typeof node.fn === 'object' ? node.fn.name : undefined
        const fn = name ? namespace[name] as { rawArgs?: boolean } | undefined : undefined
        if (path.startsWith('args[') && fn?.rawArgs === true) return
      }
      walk(child, insideIndex || node.type === 'IndexNode')
    })
  }
  walk(root)
  const rangeName = root.type === 'RangeNode' && root.start?.type === 'SymbolNode' ? root.start.name : undefined
  const rangeType = rangeName && (INPUT_TYPES.includes(rangeName) || ['math', 'text', 'link', 'image'].includes(rangeName))
  const name = problem?.name ?? (rangeType ? rangeName : undefined)
  if (!name) return undefined
  const effect = problem ? `Meta Bind shows 'Undefined ${problem.functionName ? 'function' : 'symbol'} ${name}'` : 'Meta Bind reads this as a range and shows an error'
  let cause: string | undefined
  if (INPUT_TYPES.includes(name)) cause = `\`${name}\` is an input field type: use \`INPUT[${name}…:<property>]\`${BLOCK_ONLY.has(name) ? ' in a meta-bind block' : ''}`
  else if (name === 'today' || name === 'now') cause = 'Meta Bind math has no current date; date properties are text in math'
  else if (['math', 'text', 'image', 'link'].includes(name)) {
    cause = `\`${name}\` is a view type; the view type goes in the second bracket`
    const match = /^VIEW\[\s*([\w]+)\s*:(.*)\]$/.exec(source)
    if (root.type === 'RangeNode' && match?.[1] === name && !match[2].includes('][')) cause += `; \`VIEW[${match[2]}][${name}]\``
  }
  return { level: 'error', effect, cause }
}
