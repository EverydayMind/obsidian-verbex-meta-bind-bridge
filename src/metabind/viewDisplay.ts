import type { BindTarget, Diagnostic } from './parse'
import { propertyPath } from './values'
import { balancedDelimiters, evaluateMath, unbalancedParenthesesError, type ViewPart } from './viewEval'

const label = (target: BindTarget, path: string): string => `{${propertyPath(target)}}${target.storagePath === path ? '' : ` in ${target.storagePath}`}`
function displayValue(value: unknown, nullAsEmpty: boolean): string {
  // eslint-disable-next-line @typescript-eslint/no-base-to-string -- Meta Bind uses JavaScript string conversion for stored values.
  const text = String(value ?? '')
  const parsed = text.toLowerCase() === 'null' ? null : text === 'true' ? true : text === 'false' ? false : /^-?[0-9]+(?:\.[0-9]+)?$/.test(text) ? Number(text) : text
  return parsed === null ? nullAsEmpty ? '' : 'null' : String(parsed)
}
function show(text: string): string {
  if (!text) return '(empty)'
  const quote = text.trim() !== text || Array.from(text).some((char) => char.charCodeAt(0) < 32)
  const head = text.length > 200 ? `${text.slice(0, 200)}…` : text
  const note = text.length > 200 ? ` (${text.length} characters; cut)` : ''
  return `${quote ? JSON.stringify(head) : head}${note}`
}
// Meta Bind quotes the text as is; only line breaks and other control characters are escaped to keep the report one line.
const escapeControl = (text: string): string =>
  Array.from(text).map((char) => char.charCodeAt(0) < 32 ? JSON.stringify(char).slice(1, -1) : char).join('')
export function viewDelimiterDiagnostic(parts: ViewPart[]): Diagnostic | undefined {
  return balancedDelimiters(parts) ? undefined : { level: 'error', effect: unbalancedParenthesesError }
}
export function viewDisplay(parts: ViewPart[], source: string, path: string, nullAsEmpty: boolean, write: string | undefined): { facts: string[]; diagnostic?: Diagnostic } {
  const facts: string[] = []
  const delimiterError = viewDelimiterDiagnostic(parts)
  if (delimiterError) return { facts, diagnostic: delimiterError }
  const refs = parts.filter((part): part is Exclude<ViewPart, string> => typeof part !== 'string')
  const temporary = refs.find(({ target }) => target.storageType !== 'frontmatter')
  if (temporary) return { facts: [`Display: not computed: temporary storage values are not read ({${temporary.target.storageType}^${propertyPath(temporary.target)}})`] }
  const index = parts.findIndex((part) => typeof part !== 'string')
  const before = parts.slice(0, index).filter((part): part is string => typeof part === 'string').join('').replace(/\s/g, '')
  const after = parts.slice(index + 1).filter((part): part is string => typeof part === 'string').join('').replace(/\s/g, '')
  if (refs.length === 1 && /^\(*$/.test(before) && /^\)*$/.test(after) && before.length === after.length) {
    const { value, target } = refs[0]
    const text = displayValue(value, nullAsEmpty)
    let suffix = ''
    if (typeof value === 'string' && (/^\[\[[^[\]]+\]\]$/.test(value.trim()) || /^\[[^[\]]*\]\([^()\s]+\)$/.test(value.trim()))) {
      const ref = /\{([^}]*)\}/.exec(source)?.[1] ?? propertyPath(target)
      suffix = ` — shown as plain text: a math VIEW does not render links (VIEW[{${ref}}][link] shows it as a link)`
    }
    facts.push(`Display: ${show(text)}${suffix}`)
    if (write && value !== null && typeof value === 'object') facts.push(`Meta Bind writes the text ${JSON.stringify(text)} to ${write}, not ${Array.isArray(value) ? 'a list' : 'an object'}.`)
    return { facts }
  }
  const result = evaluateMath(parts)
  if (result.code === 'UNBALANCED_DELIMITERS') return { facts, diagnostic: { level: 'error', effect: result.text } }
  if (result.code === 'UNSUPPORTED_EXPRESSION') return { facts: [`Display: ${result.text}`] }
  if (result.code === 'COLLECTION') return { facts: [`Display: not computed: ${label(result.target, path)} holds a${result.kind === 'object' ? 'n' : ''} ${result.kind} (outside what this Bridge evaluates)`] }
  if (result.code === 'CONVERSION_ERROR') {
    const target = label(result.target, path)
    const date = /^\d{4}-\d{2}-\d{2}/.test(result.value) ? '; date properties are text in math' : ''
    const cut = result.value.length > 200
    const value = escapeControl(result.value.slice(0, 200)) + (cut ? '…' : '')
    if (write) facts.push(`With the stored values Meta Bind writes this error text to ${write} when the note is shown.`)
    return { facts, diagnostic: { level: 'warning', effect: `With the stored values Meta Bind shows an error box here: [MB_EXPRESSION] "failed to evaluate expression" caused by error "Cannot convert "${value}" to a number" (${target} holds text${date}${cut ? '; value cut at 200 characters' : ''}). Change the expression, or store a number in ${target}.` } }
  }
  const empty = result.empty ?? []
  const suffix = empty.length === 1 ? ` (${label(empty[0], path)} has no value; Meta Bind passes an empty value, which arithmetic counts as 0)` : empty.length ? ` (${empty.map((target) => label(target, path)).join(', ')} have no value; Meta Bind passes empty values, which arithmetic counts as 0)` : ''
  return { facts: [`Display: ${show(displayValue(result.text, nullAsEmpty))}${suffix}`] }
}
