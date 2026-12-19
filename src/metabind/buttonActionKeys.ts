import { record, type Diagnostic } from './parse'

// Meta Bind 1.5.1 main.js, button action validators (X_ … lv, uv) and the button config validator (fv).
export const actions: Record<string, [string[], string[]]> = {
  command: [['command'], []], js: [['file'], ['args']], open: [['link'], ['newTab']],
  input: [['str'], []], sleep: [['ms'], []],
  templaterCreateNote: [['templateFile'], ['folderPath', 'fileName', 'openNote', 'openIfAlreadyExists']],
  runTemplaterFile: [['templateFile'], []], updateMetadata: [['bindTarget', 'evaluate', 'value'], []],
  createNote: [['fileName'], ['folderPath', 'openNote', 'openIfAlreadyExists']],
  replaceInNote: [['fromLine', 'toLine', 'replacement'], ['templater']],
  replaceSelf: [['replacement'], ['templater']], regexpReplaceInNote: [['regexp', 'replacement'], ['regexpFlags']],
  insertIntoNote: [['line', 'value'], ['templater']], inlineJS: [['code'], ['args']],
}
const list = (items: string[]) => items.length < 2 ? items[0] : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

export function buttonActionDiagnostics(raw: unknown): Diagnostic[] {
  if (!record(raw)) return []
  const messages: string[] = []
  const missing = ['label', 'style'].filter((key) => !Object.hasOwn(raw, key))
  if (missing.length) messages.push(`Meta Bind rejects the button: it has no ${list(missing)}.`)
  if (!Object.hasOwn(raw, 'action') && !Object.hasOwn(raw, 'actions')) messages.push('Meta Bind rejects the button: it has no action or actions.')
  const entries = Array.isArray(raw.actions) ? raw.actions : Object.hasOwn(raw, 'action') ? [raw.action] : []
  entries.forEach((action, index) => {
    if (!record(action)) return
    const n = index + 1
    if (!Object.hasOwn(action, 'type')) { messages.push(`Meta Bind rejects action ${n}: it has no type.`); return }
    const type = String(action.type)
    if (!Object.hasOwn(actions, type)) { messages.push(`Meta Bind rejects action ${n}: type ${JSON.stringify(type)} is not a Meta Bind action type.`); return }
    const [required, optional] = actions[type]
    const absent = required.filter((key) => !Object.hasOwn(action, key))
    const unknown = Object.keys(action).filter((key) => !['type', ...required, ...optional].includes(key))
    if (!absent.length && !unknown.length) return
    const article = /^[aeiou]/i.test(type) ? 'An' : 'A'
    const detail = absent.length ? `This action has ${list(absent.map((key) => `no ${key}`))}${unknown.length ? `, and has keys Meta Bind does not know: ${unknown.join(', ')}` : ''}.` : `This action has keys Meta Bind does not know: ${unknown.join(', ')}.`
    const extra = type === 'updateMetadata' ? ' evaluate is false for a plain value. One updateMetadata action changes one property; to change two properties, use two updateMetadata actions, each with bindTarget, evaluate and value.' : ''
    messages.push(`Meta Bind rejects action ${n} (${type}). ${article} ${type} action needs ${list(required)}. ${detail}${extra}`)
  })
  return messages.map((effect) => ({ level: 'error', effect }))
}
