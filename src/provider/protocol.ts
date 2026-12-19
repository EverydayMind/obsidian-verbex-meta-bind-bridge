export const AGENT_CAPABILITY_PROVIDER = Symbol.for('dev.agentinterop.capability-provider')
export const HOST_ADVERTISEMENT = Symbol.for('dev.agentinterop.host')
export const PROVIDERS_CHANGED_EVENT = 'agentinterop:providers-changed'
export const HOST_CAPABILITIES_CONTRACT = 'host-capabilities-v1'

export const PLUGIN_ID = 'verbex-meta-bind-bridge'
export const META_BIND_PLUGIN_ID = 'obsidian-meta-bind-plugin'
export const VERBEX_PLUGIN_ID = 'verbex'

export const META_EFFECT = 'dev.agentinterop/effect'
export const META_GROUP = 'dev.agentinterop/group'
export const META_KEYWORDS = 'dev.agentinterop/keywords'
export const META_MAX_RESULT_CHARS = 'dev.agentinterop/maxResultChars'
export const META_CODE_BLOCK_LANGUAGES = 'dev.agentinterop/codeBlockLanguages'
export const META_ERROR = 'dev.agentinterop/error'
export const META_EVIDENCE_PATHS = 'dev.agentinterop/evidencePaths'

export const TOOL_NAMES = ['note_fields', 'meta_bind_guide'] as const
export type ToolName = (typeof TOOL_NAMES)[number]
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type JsonObject = { [key: string]: Json }
export type ToolResult = {
  content: Array<{ type: 'text'; text: string }>
  isError?: boolean
  _meta?: JsonObject
}
export type InvocationContext = { signal?: AbortSignal }
