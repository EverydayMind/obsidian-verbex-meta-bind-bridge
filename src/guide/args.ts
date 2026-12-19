import { NoteFieldsError } from '../metabind/noteFields'
import { record } from '../metabind/parse'
import { TOPICS, type TopicId } from './content'

export function guideArgs(args: unknown): { topic: TopicId; name?: string } {
  const invalid = () => { throw new NoteFieldsError('INVALID_ARGUMENT', `Allowed topics: ${TOPICS.join(', ')}. Example: meta_bind_guide({"topic":"inputs","name":"slider"}).`) }
  if (!record(args) || Object.keys(args).some(k => k !== 'topic' && k !== 'name') || typeof args.topic !== 'string' || !TOPICS.includes(args.topic as TopicId) || (args.name !== undefined && (typeof args.name !== 'string' || args.name.trim().length < 1 || args.name.trim().length > 64))) return invalid()
  return { topic: args.topic as TopicId, ...(typeof args.name === 'string' ? { name: args.name.trim() } : {}) }
}
