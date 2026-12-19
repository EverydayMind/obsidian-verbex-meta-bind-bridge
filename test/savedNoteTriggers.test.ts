import { describe, expect, it } from 'vitest'
import { META_SAVED_NOTE_TRIGGERS, SAVED_NOTE_HINT_CONTRACT, SAVED_NOTE_TRIGGER_LIMITS } from '../contracts/agentinterop/saved-note-hint-v1/protocol'
import { buildTools } from '../src/provider/descriptor'
import { contractSupport, hostSupport } from '../src/provider/hostSupport'
import { createBridgeRuntime } from '../src/provider/provider'
import { HOST_ADVERTISEMENT, META_EFFECT, type JsonObject } from '../src/provider/protocol'
import { ports } from './fakeMetaBind'

describe('saved note triggers', () => {
  it('only advertises triggers when both contracts are supported, reading changes on every describe', () => {
    const contracts: string[] = ['host-capabilities-v1']
    const app = { plugins: { plugins: { verbex: { [HOST_ADVERTISEMENT]: { protocol: 'agentinterop', contracts } } } } }
    const { provider } = createBridgeRuntime(ports({
      hostSupported: () => hostSupport(app) === 'supported',
      savedNoteHintSupported: () => contractSupport(app, SAVED_NOTE_HINT_CONTRACT) === 'supported',
    }), '1')
    const original = JSON.stringify(provider.describe())
    const tool = () => (provider.describe().tools as JsonObject[])[0]
    expect((tool()._meta as JsonObject)[META_SAVED_NOTE_TRIGGERS]).toBeUndefined()
    contracts.push(SAVED_NOTE_HINT_CONTRACT)
    expect((tool()._meta as JsonObject)[META_SAVED_NOTE_TRIGGERS]).toEqual(['INPUT[', 'VIEW[', 'BUTTON[', '```meta-bind'])
    contracts.shift()
    expect(provider.describe().tools).toEqual([])
    expect((buildTools(false, true)[0]._meta as JsonObject)[META_SAVED_NOTE_TRIGGERS]).toBeUndefined()
    contracts.push('host-capabilities-v1')
    contracts.shift()
    expect(JSON.stringify(provider.describe())).toBe(original)
  })

  it('meets trigger limits and describes a read tool with a required string path', () => {
    const { provider } = createBridgeRuntime(ports({ savedNoteHintSupported: () => true }), '1')
    const tool = (provider.describe().tools as JsonObject[])[0]
    const meta = tool._meta as JsonObject
    const triggers = meta[META_SAVED_NOTE_TRIGGERS] as string[]
    expect(triggers.length).toBeGreaterThanOrEqual(1)
    expect(triggers.length).toBeLessThanOrEqual(SAVED_NOTE_TRIGGER_LIMITS.maxTriggers)
    expect(new Set(triggers).size).toBe(triggers.length)
    for (const trigger of triggers) {
      expect(trigger.length).toBeGreaterThanOrEqual(SAVED_NOTE_TRIGGER_LIMITS.minTriggerChars)
      expect(trigger.length).toBeLessThanOrEqual(SAVED_NOTE_TRIGGER_LIMITS.maxTriggerChars)
      expect(trigger).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/)
    }
    const schema = tool.inputSchema as JsonObject
    expect(meta[META_EFFECT]).toBe('read')
    expect(schema.required).toContain('path')
    expect(((schema.properties as JsonObject).path as JsonObject).type).toBe('string')
  })
})
