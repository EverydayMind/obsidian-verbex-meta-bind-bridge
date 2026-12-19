import { guideArgs } from '../guide/args'
import { CONTENT } from '../guide/content'
import { readGuideEnvironment } from '../guide/environment'
import { checkExample } from '../guide/examples'
import { renderGuide, type Verdicts } from '../guide/render'
import type { AssetsDescriptor, ReadAssetResult } from '../../contracts/agentinterop/host-capabilities-v1/protocol'
import type { AnswerCheckMember } from '../../contracts/agentinterop/answer-check-v1/protocol'
import { checkAnswer } from '../metabind/answerCheck'
import { checkCancelled, normalizeNotePath, noteFields, noteFieldsArgs, NoteFieldsError, type NotePorts } from '../metabind/noteFields'
import { DeclarationShapeError } from '../metabind/parse'
import { exampleCall } from '../metabind/report'
import { describeAgentAssets, readAgentAsset } from './agentSkills'
import { buildToolAvailability, type ToolAvailability } from './availability'
import { resolveMetaBind } from './capabilities'
import { buildDescriptor } from './descriptor'
import type { MetaBindStatus } from './hostSupport'
import { META_ERROR, META_EVIDENCE_PATHS, TOOL_NAMES, type InvocationContext, type JsonObject, type ToolResult } from './protocol'

export type BridgePorts = NotePorts & {
  hostSupported(): boolean
  answerCheckSupported(): boolean
  savedNoteHintSupported(): boolean
  anyNotePath(): string | undefined
  metaBind(): MetaBindStatus
  locale(): 'ko' | 'en'
  membersChanged?(): void
}

type Provider = {
  protocol: 'agentinterop'
  protocolVersion: 1
  describe(): JsonObject
  callTool(name: string, args: unknown, ctx?: InvocationContext): Promise<ToolResult>
  dispose(): Promise<void>
  describeAssets?(): AssetsDescriptor
  readAsset?(request: unknown): ReadAssetResult
  toolAvailability?(): ToolAvailability
  answerCheck?: AnswerCheckMember
}

export type BridgeRuntime = { provider: Provider; syncHostMembers(): boolean; dispose(): void }

const HOST_MEMBERS = ['describeAssets', 'readAsset', 'toolAvailability', 'answerCheck'] as const
const EXAMPLE_PATH = 'Projects/Alpha.md'

function errorResult(code: string, message: string, evidencePaths?: string[]): ToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: message }],
    _meta: {
      [META_ERROR]: { code, retryable: code === 'METABIND_NOT_READY' },
      ...(evidencePaths === undefined ? {} : { [META_EVIDENCE_PATHS]: evidencePaths }),
    },
  }
}

const retry = (code: string, message: string, path = EXAMPLE_PATH): ToolResult =>
  errorResult(code, `${message} Call ${exampleCall(path)}.`)
const retryGuide = (code: string, message: string): ToolResult => errorResult(code, `${message} Then call meta_bind_guide again.`)

export function createBridgeRuntime(ports: BridgePorts, version: string): BridgeRuntime {
  let disposed = false
  let initialized = false
  let notificationPending = false
  const dispose = () => {
    disposed = true
    for (const member of HOST_MEMBERS) Reflect.deleteProperty(provider, member)
  }

  const provider: Provider = {
    protocol: 'agentinterop',
    protocolVersion: 1,
    describe() {
      return buildDescriptor(version, syncHostMembers(), ports.savedNoteHintSupported())
    },
    async callTool(name, args, ctx): Promise<ToolResult> {
      const guide = name === 'meta_bind_guide'
      if (disposed) return guide ? retryGuide('DISPOSED', 'Verbex Meta Bind Bridge is shutting down. Wait for it to load again.')
        : retry('DISPOSED', 'Verbex Meta Bind Bridge is shutting down. Wait for it to load again.')
      const [tool] = TOOL_NAMES
      if (!TOOL_NAMES.includes(name as typeof TOOL_NAMES[number])) return errorResult('UNKNOWN_TOOL', 'This bridge offers note_fields and meta_bind_guide.')
      let path = EXAMPLE_PATH
      let metaBindVersion: string | undefined
      try {
        checkCancelled(ctx?.signal)
        if (!ports.hostSupported()) return errorResult('HOST_UNSUPPORTED', 'Update Verbex to use Verbex Meta Bind Bridge.')
        if (guide) {
          const input = guideArgs(args)
          const resolved = resolveMetaBind(ports.metaBind(), 'meta_bind_guide')
          if (!resolved.ok) {
            if (resolved.problem === 'disabled') return errorResult('METABIND_DISABLED', 'Enable Meta Bind in Settings \u2192 Community plugins.')
            if (resolved.problem === 'not_ready') return retryGuide('METABIND_NOT_READY', 'Wait a few seconds for Meta Bind to finish starting.')
            return errorResult('METABIND_API_UNAVAILABLE', 'This Meta Bind version lacks a required parser or settings. Use Meta Bind 1.5.x.')
          }
          const env = readGuideEnvironment(ports, resolved)
          const verdicts: Verdicts = new Map()
          for (const topic of Object.values(CONTENT)) for (const block of topic.blocks) if (block.kind === 'example') verdicts.set(block.example, checkExample(block.example, resolved.parser, ports, env))
          checkCancelled(ctx?.signal)
          if (disposed) return retryGuide('DISPOSED', 'Wait for Verbex Meta Bind Bridge to load again.')
          return { content: [{ type: 'text', text: renderGuide(input, env, verdicts, 'en') }], _meta: { [META_EVIDENCE_PATHS]: [] } }
        }
        const input = noteFieldsArgs(args)
        path = input.path
        const resolved = resolveMetaBind(ports.metaBind(), tool)
        metaBindVersion = resolved.version
        if (!resolved.ok) {
          switch (resolved.problem) {
            case 'disabled': return errorResult('METABIND_DISABLED', 'Enable Meta Bind in Settings → Community plugins.')
            case 'not_ready': return retry('METABIND_NOT_READY', 'Wait a few seconds for Meta Bind to finish starting.', path)
            case 'api_missing': return errorResult('METABIND_API_UNAVAILABLE', 'This Meta Bind version lacks a required parser or settings. Use Meta Bind 1.5.x.')
          }
        }
        const result = await noteFields(ports, resolved.parser, resolved.settings, input, ctx?.signal, resolved.math)
        checkCancelled(ctx?.signal)
        if (disposed) return retry('DISPOSED', 'Wait for Verbex Meta Bind Bridge to load again.', path)
        return { content: [{ type: 'text', text: result.text }], _meta: { [META_EVIDENCE_PATHS]: result.evidencePaths } }
      } catch (error) {
        if (ctx?.signal?.aborted || (error instanceof NoteFieldsError && error.code === 'CANCELLED')) {
          return guide ? retryGuide('CANCELLED', 'The call was cancelled.') : retry('CANCELLED', 'The call was cancelled. Start a new call if needed.', path)
        }
        if (error instanceof NoteFieldsError) {
          if (name === 'note_fields' && error.code === 'INVALID_ARGUMENT' && typeof args === 'object' && args !== null && 'path' in args && typeof args.path === 'string' && !/\.[^/\\]+$/.test(args.path)) {
            const candidate = normalizeNotePath(`${args.path}.md`)
            if (candidate && !candidate.split('/').some((part) => part.startsWith('.')) && ports.noteExists(candidate)) {
              return errorResult(error.code, `${error.message} Existing exact path: ${JSON.stringify(candidate)}. ${exampleCall(candidate)}.`, [candidate])
            }
          }
          return errorResult(error.code, error.message, error.evidencePaths)
        }
        if (!guide && error instanceof DeclarationShapeError) {
          const current = metaBindVersion ? ` (${metaBindVersion.slice(0, 48)})` : ''
          return errorResult('METABIND_API_UNAVAILABLE', `This Meta Bind version${current} returns a different declaration shape; tested with 1.5.x. Use a compatible Meta Bind version.`)
        }
        if (guide) return errorResult('INTERNAL', 'The bridge could not build the guide. Call meta_bind_guide again.')
        return retry('INTERNAL', 'The bridge could not complete the inspection. Check that the note opens in Obsidian.', path)
      }
    },
    async dispose(): Promise<void> {
      dispose()
    },
  }

  function syncHostMembers(): boolean {
    const supported = !disposed && ports.hostSupported()
    let changed = false
    const members = {
        describeAssets: () => {
          if (disposed) throw new Error('Provider disposed')
          return describeAgentAssets()
        },
        readAsset: (request: unknown) => {
          if (disposed) throw new Error('Provider disposed')
          return readAgentAsset(request)
        },
        toolAvailability: () => buildToolAvailability(() => ports.metaBind(), () => ports.locale()),
        answerCheck: { version: 1 as const, triggers: ['INPUT[', 'VIEW[', 'BUTTON[', 'meta-bind'], check: (request: { text: string }) => checkAnswer(request, () => ports.metaBind(), () => ports.anyNotePath()) },
      }
    for (const member of HOST_MEMBERS) {
      const enabled = member === 'answerCheck' ? !disposed && ports.answerCheckSupported() : supported
      if (enabled && !Object.hasOwn(provider, member)) {
        Object.defineProperty(provider, member, { value: members[member], enumerable: true, writable: true, configurable: true })
        changed = true
      } else if (!enabled && Object.hasOwn(provider, member)) {
        Reflect.deleteProperty(provider, member)
        changed = true
      }
    }
    if (initialized && changed && !notificationPending && ports.membersChanged) {
      notificationPending = true
      queueMicrotask(() => {
        notificationPending = false
        if (!disposed) ports.membersChanged?.()
      })
    }
    return supported
  }

  syncHostMembers()
  initialized = true
  return { provider, syncHostMembers, dispose }
}
