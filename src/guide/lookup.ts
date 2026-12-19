import { ENTRY_NOTES, SETTING_NOTES, TOPICS, type TopicId } from './content'
export type Entry = { name: string; kind: string; topic: TopicId; key: string }
const topicFor: Record<string, TopicId> = { input: 'inputs', arg: 'inputs', view: 'views', viewarg: 'views', action: 'buttons', setting: 'settings' }
export const ENTRIES: Entry[] = [...Object.keys(ENTRY_NOTES), ...Object.keys(SETTING_NOTES).map(k => `setting:${k}`)].map(key => { const [kind, name] = key.split(':'); return { name, kind, topic: topicFor[kind], key } })
const aliases: Record<string, TopicId> = { 'meta-bind': 'inputs', 'meta-bind-button': 'buttons', 'meta-bind-js-view': 'javascript', 'meta-bind-embed': 'templates', ...Object.fromEntries(TOPICS.map(t => [t, t])) }
function distance(a: string, b: string): number {
  let row = Array.from({length: b.length + 1}, (_, i) => i)
  for (let i = 0; i < a.length; i++) { const next = [i + 1]; for (let j = 0; j < b.length; j++) next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + Number(a[i] !== b[j]))); row = next }
  return row[b.length]
}
export function lookup(topic: TopicId, name?: string): { topic: TopicId; entry?: Entry; also?: Entry[]; closest?: string[]; missing?: string } {
  if (!name) return { topic }
  const query = name.trim().toLowerCase()
  if (aliases[query]) return { topic: aliases[query] }
  const matches = ENTRIES.filter(e => e.name.toLowerCase() === query)
  if (matches.length) { const entry = matches.find(e => e.topic === topic) ?? matches[0]; return { topic: entry.topic, entry, also: matches.filter(e => e !== entry) } }
  const closest = [...new Set(ENTRIES.filter(e => e.topic === topic).map(e => e.name))].map(n => ({ n, d: distance(query, n.toLowerCase()) })).filter(x => x.d <= 3 || (query.length >= 3 && x.n.toLowerCase().slice(0, 3) === query.slice(0, 3))).sort((a, b) => a.d - b.d || a.n.localeCompare(b.n)).slice(0, 3).map(x => x.n)
  return { topic, missing: name, closest }
}
