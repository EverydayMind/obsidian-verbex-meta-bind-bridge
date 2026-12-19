import { META_SAVED_NOTE_TRIGGERS } from '../../contracts/agentinterop/saved-note-hint-v1/protocol'
import {
  META_CODE_BLOCK_LANGUAGES, META_EFFECT, META_GROUP, META_KEYWORDS, META_MAX_RESULT_CHARS,
  PLUGIN_ID, type JsonObject,
} from './protocol'

export const MAX_PATH_CHARS = 512
export const MAX_TEXT_CHARS = 20_000
export const KEYWORDS = [
  'meta bind', 'metabind', 'meta-bind', 'INPUT[', 'VIEW[', 'BUTTON[', '입력 필드', 'input field',
  'view field', '보기 필드', '슬라이더', 'slider', '선택 상자', '토글', 'toggle',
]
export const CODE_BLOCK_LANGUAGES = ['meta-bind', 'meta-bind-button', 'meta-bind-js-view', 'meta-bind-embed']

const DESCRIPTION = 'Checks Meta Bind fields (inline INPUT, VIEW and BUTTON in backticks, and meta-bind code blocks) with Meta Bind\'s own parser. ' +
  'Only `path`: lists every field in that note — what it is bound to, the stored value, the allowed values, what a VIEW shows, what each button would do — and every problem Meta Bind would silently ignore. ' +
  '`path` and `text`: checks Markdown you plan to put into that note, before you write it. ' +
  'Example calls: {"path":"Projects/Alpha.md"} and {"path":"Projects/Alpha.md","text":"- Status: `INPUT[inlineSelect(option(todo), option(done)):status]`"}. ' +
  'It never changes files and never presses buttons; to change a value, edit the frontmatter with update_frontmatter.'

export function buildTools(hostAdvertises: boolean, savedNoteHintSupported = false): JsonObject[] {
  return [{
    name: 'note_fields',
    description: DESCRIPTION,
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['path'],
      properties: {
        path: { type: 'string', minLength: 1, maxLength: MAX_PATH_CHARS, description: 'Vault path of an existing Markdown (.md) note.' },
        text: { type: 'string', maxLength: MAX_TEXT_CHARS, description: 'Draft Markdown to check in the context of the note.' },
        from_line: { type: 'integer', minimum: 1, description: 'Include declarations from this 1-based line onward.' },
      },
    },
    _meta: {
      [META_EFFECT]: 'read',
      [META_GROUP]: 'core',
      [META_KEYWORDS]: [...KEYWORDS],
      [META_MAX_RESULT_CHARS]: 12_000,
      ...(hostAdvertises ? { [META_CODE_BLOCK_LANGUAGES]: [...CODE_BLOCK_LANGUAGES] } : {}),
      ...(hostAdvertises && savedNoteHintSupported ? { [META_SAVED_NOTE_TRIGGERS]: ['INPUT[', 'VIEW[', 'BUTTON[', '```meta-bind'] } : {}),
    },
  }]
}

export function buildDescriptor(version: string, hostAdvertises: boolean, savedNoteHintSupported: boolean): JsonObject {
  return {
    provider: {
      id: PLUGIN_ID,
      name: 'Verbex Meta Bind Bridge',
      version,
      description: 'Read-only Meta Bind field checks and stored values for the Verbex AI agent.',
    },
    tools: hostAdvertises ? buildTools(true, savedNoteHintSupported) : [],
  }
}
